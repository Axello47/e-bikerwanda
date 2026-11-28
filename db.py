"""Oracle connection for the EbikeCare web app (python-oracledb, thin mode, no Oracle client needed)."""
import os

import oracledb

DSN = os.environ.get("EBIKE_DB_DSN", "localhost:1521/wed_29273_axel_ebikecare_db")
USER = os.environ.get("EBIKE_DB_USER", "axel_admin")
PASSWORD = os.environ.get("EBIKE_DB_PASSWORD")

_pool = None


def _get_pool():
    global _pool
    if _pool is None:
        if not PASSWORD:
            raise RuntimeError("Set EBIKE_DB_PASSWORD before starting the app (see README).")
        _pool = oracledb.create_pool(user=USER, password=PASSWORD, dsn=DSN, min=1, max=4, increment=1)
    return _pool


def get_conn():
    return _get_pool().acquire()


def rows(cur):
    """Turn the last query into a list of dicts with lower-case keys."""
    cols = [d[0].lower() for d in cur.description]
    return [dict(zip(cols, r)) for r in cur.fetchall()]
