# EbikeCare web app (innovation: user interface)

Live (read-only snapshot): https://e-bikerwanda.vercel.app
Database project: https://github.com/Axello47/axel_29273_ebikeCare

A Python web app on top of the real Oracle database (`wed_29273_axel_ebikecare_db`, schema `axel_admin`). It shows the cooperative's e-bikes on a map of Kigali, lists the fleet, shows analytics and the database's own activity. The business rules stay in PL/SQL: the app only reads data and calls the package.

## What it does
| Screen | What you see | Where PL/SQL runs |
|---|---|---|
| Map | Real Kigali roads from OpenStreetMap, every bike as a dot colored by battery health (green healthy, amber ring watch, red with ring replace soon). Two thirds of the bikes glide along the nearest main road; the rest stay parked. Filter by cooperative or show only bikes with overdue service. | `ebike_pkg.next_service_due()` and `ebike_pkg.battery_health_score()` are called in the SQL for every bike |
| Bike panel | Battery, service distance, history, trips, inspections. Forms to log a service and to swap the battery. | `ebike_pkg.log_service` (savepoint + commit), `ebike_pkg.assign_battery`, trigger `trg_bike_battery_check`, trigger `trg_bike_audit` |
| Fleet | Sortable, searchable table of all bikes. | same functions |
| Analytics | Mileage vs battery health, health distribution, cooperatives, chemistry mix, last 7 days. | view `vw_coop_summary` |
| Activity | Audit log, recent services, and the live output of the overdue-bikes cursor. | `trg_bike_audit`, cursor in `ebike_pkg.list_overdue` (read through DBMS_OUTPUT) |

Errors from Oracle are shown as they are. Try it in the demo:
- Log a service with an odometer lower than the current one: **ORA-20003 Invalid mileage**.
- Swap in battery `DEPOT-WORN-01` (14.5%): **ORA-20001 Battery health is critical** from the trigger.

`DEPOT-WORN-01` and `DEPOT-WORN-02` are two worn batteries added to the depot only for this demo.

Battery colors: 95% and above healthy, 92 to 95% watch, below 92% replace soon. These are display bands only; the hard rule (below 20% cannot be assigned) is in the trigger.

## How to run
1. Oracle XE must be running (services `OracleServiceXE` and the listener). If the app says it can't reach Oracle, open SQL*Plus as SYS and run `alter system register;`.
2. Install once: `pip install -r requirements.txt`
3. Start: double-click `run.bat` (it asks for the `axel_admin` password) or
   `set EBIKE_DB_PASSWORD=...` then `python app.py`
4. Open http://127.0.0.1:5050

Optional settings: `EBIKE_DB_DSN` (default `localhost:1521/wed_29273_axel_ebikecare_db`), `EBIKE_DB_USER` (default `axel_admin`).

## Data
- Roads: OpenStreetMap via the Overpass API (`tools/fetch_roads.py`), saved in `static/data/kigali_roads.geojson`, © OpenStreetMap contributors.
- Bike positions: `tools/snap_bikes.py` placed each bike on a real main or secondary road and saved `lat`/`lon` in Oracle.
- Everything else is read live from Oracle on each request.

## Built with
Flask, python-oracledb (thin mode, no Oracle client needed), MapLibre GL JS, hand-drawn SVG charts, Geist font. Needs internet for the map library and the font (loaded from CDNs).

## Online copy
Vercel serves `dist/`, a read-only snapshot of every screen. Logging a service or swapping a battery runs PL/SQL, so those forms only work in the local live version.
To refresh it: start Oracle, `set EBIKE_DB_PASSWORD=...`, `python tools/export_static.py`, commit and push. Vercel redeploys on every push.

## Screenshots
See `screenshots/`.
