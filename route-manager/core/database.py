import datetime
import json
import os
import sqlite3
from pathlib import Path

import win32crypt

HOME = Path(os.environ["LOCALAPPDATA"]) / "SUBTYPE-RouteManager"


def now():
    return datetime.datetime.now().astimezone().isoformat(timespec="seconds")


def secret(value=None):
    p = HOME / "tago.dpapi"
    if value is not None:
        p.write_bytes(
            win32crypt.CryptProtectData(value.encode(), None, None, None, None, 1)
        )
    return (
        win32crypt.CryptUnprotectData(p.read_bytes(), None, None, None, 1)[1].decode()
        if p.exists()
        else ""
    )


class DB:
    def __init__(self, folder=HOME):
        folder.mkdir(exist_ok=True, parents=True)
        self.c = sqlite3.connect(folder / "cache.db", timeout=20)
        self.c.executescript("""
  pragma journal_mode=WAL;
  create table if not exists items(k text primary key,meta text,body text,status text,reason text,pending integer,stamp text);
  create table if not exists settings(k text primary key,v text);
  create table if not exists log(stamp text,msg text);
  """)

    def config(self, k, default=None):
        row = self.c.execute("select v from settings where k=?", (k,)).fetchone()
        return json.loads(row[0]) if row else default

    def put(self, k, v):
        with self.c:
            self.c.execute("replace into settings values(?,?)", (k, json.dumps(v)))

    def log(self, msg):
        with self.c:
            self.c.execute("insert into log values(?,?)", (now(), msg))

    def rows(self):
        return [
            (k, json.loads(m), s, e, p, t)
            for k, m, s, e, p, t in self.c.execute(
                "select k,meta,status,reason,pending,stamp from items order by rowid desc"
            )
        ]

    def get(self, k):
        return json.loads(
            self.c.execute("select body from items where k=?", (k,)).fetchone()[0]
        )

    def save(self, r, status="목록", reason="", fresh=False):
        sql = "insert or ignore" if fresh else "replace"
        meta = {
            k: r.get(k)
            for k in [
                "provider",
                "id",
                "region",
                "city",
                "no",
                "operator",
                "kind",
                "name",
            ]
        }
        self.c.execute(
            sql + " into items values(?,?,?,?,?,0,?)",
            (
                key(r),
                json.dumps(meta, ensure_ascii=False),
                json.dumps(r, ensure_ascii=False),
                status,
                reason,
                now(),
            ),
        )

    def queue(self, keys):
        with self.c:
            self.c.executemany(
                "update items set pending=1 where k=?", [(k,) for k in keys]
            )


def key(r):
    return "|".join(str(r.get(k) or "") for k in ("provider", "region", "id"))
