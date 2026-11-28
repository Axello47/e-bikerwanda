"""EbikeCare web app: map, fleet, analytics and activity on top of the Oracle database.

Business rules stay in PL/SQL (package ebike_pkg and its triggers). This app only reads data
and calls the package procedures.
"""
import oracledb
from flask import Flask, jsonify, render_template, request

from db import get_conn, rows

app = Flask(__name__)

# battery state-of-health bands used for colors (the critical < 20% rule lives in the trigger)
GOOD, WATCH = 95, 92

BIKE_SQL = """
select b.bike_id, b.plate_no, c.coop_id, c.coop_name, b.status, b.mileage_km, b.last_service_km,
       b.mileage_km - b.last_service_km as km_since_service,
       ebike_pkg.next_service_due(b.bike_id) as km_left,
       b.lat, b.lon, bt.battery_id, bt.serial_no, bt.chemistry, bt.health_pct, bt.cycles,
       case when bt.battery_id is null then null
            else ebike_pkg.battery_health_score(bt.battery_id) end as health_score
from bike b
join cooperative c on c.coop_id = b.coop_id
left join battery bt on bt.battery_id = b.battery_id
"""


def band(health):
    if health is None:
        return "none"
    if health >= GOOD:
        return "good"
    if health >= WATCH:
        return "watch"
    return "replace"


def shape_bike(r):
    r["band"] = band(r["health_pct"])
    r["overdue"] = r["km_left"] is not None and r["km_left"] < 0
    return r


def db_error(e):
    """Return the Oracle message (trigger or package exception) to the UI."""
    err = e.args[0]
    msg = getattr(err, "message", str(err)).split("\n")[0]
    return jsonify(ok=False, code=getattr(err, "code", None), message=msg), 400


@app.get("/")
def index():
    return render_template("index.html", good=GOOD, watch=WATCH)


@app.get("/api/bikes")
def bikes():
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute(BIKE_SQL + " order by b.bike_id")
        return jsonify([shape_bike(r) for r in rows(cur)])


@app.get("/api/bike/<int:bike_id>")
def bike(bike_id):
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute(BIKE_SQL + " where b.bike_id = :id", id=bike_id)
        found = rows(cur)
        if not found:
            return jsonify(ok=False, message="Unknown bike"), 404
        data = shape_bike(found[0])
        cur.execute("""select j.job_id, to_char(j.job_date, 'YYYY-MM-DD') as job_date, s.type_name,
                              j.mileage_at_service, j.notes,
                              (select listagg(p.part_name || ' x' || p.qty, ', ') within group (order by p.part_id)
                                 from part_used p where p.job_id = j.job_id) as parts
                       from maintenance_job j join service_type s on s.type_id = j.type_id
                       where j.bike_id = :id order by j.job_id desc fetch first 6 rows only""", id=bike_id)
        data["jobs"] = rows(cur)
        cur.execute("""select t.trip_id, to_char(t.start_time, 'YYYY-MM-DD HH24:MI') as start_time,
                              t.distance_km, r.full_name as rider
                       from trip_log t join rider r on r.rider_id = t.rider_id
                       where t.bike_id = :id order by t.start_time desc fetch first 5 rows only""", id=bike_id)
        data["trips"] = rows(cur)
        cur.execute("""select to_char(insp_date, 'YYYY-MM-DD') as insp_date, brake_ok, tyre_ok, battery_ok
                       from inspection where bike_id = :id order by insp_id desc fetch first 3 rows only""",
                    id=bike_id)
        data["inspections"] = rows(cur)
        return jsonify(data)


@app.get("/api/options")
def options():
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute("select type_id, type_name, interval_km from service_type order by interval_km")
        types = rows(cur)
        cur.execute("""select battery_id, serial_no, chemistry, health_pct, cycles from battery
                       where status = 'AVAILABLE' order by health_pct desc""")
        batteries = rows(cur)
        cur.execute("select coop_id, coop_name, district from cooperative order by coop_name")
        coops = rows(cur)
        return jsonify(service_types=types, batteries=batteries, coops=coops)


@app.get("/api/summary")
def summary():
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute("select * from vw_coop_summary order by coop_name")
        coops = rows(cur)
        cur.execute("""select bt.chemistry, count(*) as total, round(avg(bt.health_pct), 1) as avg_health
                       from bike b join battery bt on bt.battery_id = b.battery_id
                       group by bt.chemistry order by total desc""")
        chem = rows(cur)
        cur.execute("""select b.bike_id, b.mileage_km, bt.health_pct, bt.cycles
                       from bike b join battery bt on bt.battery_id = b.battery_id""")
        points = rows(cur)
        cur.execute("""select count(*) as trips, nvl(sum(distance_km), 0) as km from trip_log
                       where start_time >= trunc(sysdate) - 7""")
        week = rows(cur)[0]
        cur.execute("select count(*) as jobs from maintenance_job where job_date >= trunc(sysdate) - 30")
        jobs = rows(cur)[0]
    for p in points:
        p["band"] = band(p["health_pct"])
    return jsonify(coops=coops, chemistry=chem, points=points, week=week, jobs_30d=jobs["jobs"],
                   bands={"good": GOOD, "watch": WATCH})


@app.get("/api/overdue")
def overdue():
    """Runs the cursor procedure ebike_pkg.list_overdue and returns its DBMS_OUTPUT lines."""
    limit = min(int(request.args.get("limit", 12)), 50)
    with get_conn() as conn:
        cur = conn.cursor()
        cur.callproc("dbms_output.enable")
        cur.callproc("ebike_pkg.list_overdue", [limit])
        lines, line, status = [], cur.var(str), cur.var(int)
        while True:
            cur.callproc("dbms_output.get_line", (line, status))
            if status.getvalue() != 0:
                break
            lines.append(line.getvalue())
        return jsonify(lines=lines)


@app.get("/api/activity")
def activity():
    with get_conn() as conn:
        cur = conn.cursor()
        cur.execute("""select log_id, table_name, action, old_value, new_value, changed_by,
                              to_char(changed_at, 'YYYY-MM-DD HH24:MI:SS') as changed_at
                       from audit_log order by log_id desc fetch first 40 rows only""")
        audit = rows(cur)
        cur.execute("""select j.job_id, b.plate_no, s.type_name, j.mileage_at_service, j.notes,
                              to_char(j.job_date, 'YYYY-MM-DD') as job_date
                       from maintenance_job j join bike b on b.bike_id = j.bike_id
                       join service_type s on s.type_id = j.type_id
                       order by j.job_id desc fetch first 12 rows only""")
        jobs = rows(cur)
        return jsonify(audit=audit, jobs=jobs)


@app.post("/api/bike/<int:bike_id>/service")
def log_service(bike_id):
    body = request.get_json(force=True)
    try:
        with get_conn() as conn:
            cur = conn.cursor()
            cur.callproc("ebike_pkg.log_service",
                         [bike_id, int(body["type_id"]), float(body["mileage"]), body.get("notes") or None])
        return jsonify(ok=True)
    except oracledb.DatabaseError as e:
        return db_error(e)
    except (KeyError, ValueError):
        return jsonify(ok=False, message="Pick a service type and enter the mileage."), 400


@app.post("/api/bike/<int:bike_id>/battery")
def assign_battery(bike_id):
    body = request.get_json(force=True)
    try:
        with get_conn() as conn:
            cur = conn.cursor()
            cur.callproc("ebike_pkg.assign_battery", [bike_id, int(body["battery_id"])])
        return jsonify(ok=True)
    except oracledb.DatabaseError as e:
        return db_error(e)
    except (KeyError, ValueError):
        return jsonify(ok=False, message="Pick a battery."), 400


if __name__ == "__main__":
    app.run(host="127.0.0.1", port=5050, debug=False)
