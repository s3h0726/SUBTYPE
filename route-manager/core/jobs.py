import threading
import time

from PySide6.QtCore import QThread, Signal

from collectors import sokcho, chuncheon, gbis, local_bis, osm, tago, topis
from collectors.net import Problem
from github.client import action

from .catalog import Catalog, journeys, payload, read
from .database import DB, key
from .subtype_exporter import assess, publish

LIVE = {
    "속초 BIS": sokcho,
    "GBIS": gbis,
    "TOPIS": topis,
    "춘천 BIS": chuncheon,
    "TAGO": tago,
}


def archive(x):
    return dict(
        provider="등록 자료",
        region=x["regionKo"],
        city=x["_city"],
        no=str(x.get("routeNumber") or ""),
        id=x["id"],
        kind=x.get("categoryKo"),
        operator=x["operator"]["ko"],
        name=x["line"]["ko"],
    )


def details(cat, x):
    old = payload(cat.root, x)
    return dict(
        archive(x),
        dirs=[
            dict(
                direction=j["directionId"],
                path=j["geometry"],
                stops=[
                    dict(
                        id=s.get("sourceStopId", s["id"]),
                        name=s["ko"],
                        lat=s["latitude"],
                        lon=s["longitude"],
                    )
                    for s in j["stations"]
                ],
            )
            for j in journeys(old)
        ],
    )


def matches(r, filters):
    return all(
        not values or any(v in str(r.get(k) or "") for v in values)
        for k, values in filters.items()
    )


class Job(QThread):
    status = Signal(str, int)
    result = Signal(object)

    def __init__(self, root, task, **args):
        super().__init__()
        self.root = root
        self.task = task
        self.args = args
        self.pause = threading.Event()

    def check(self):
        while self.pause.is_set() and not self.isInterruptionRequested():
            time.sleep(0.2)
        if self.isInterruptionRequested():
            raise InterruptedError()

    def run(self):
        db = DB(self.folder)
        self.db = db
        try:
            res = self.task(**self.args)
            db.c.commit()
            if isinstance(res, str):
                self.status.emit(res[:160], 100)
            self.result.emit(res)
        except Exception as e:
            msg = (
                "중단 · 남은 작업은 이어받기 가능"
                if isinstance(e, InterruptedError)
                else error(e)
            )
            db.log(msg)
            self.status.emit(msg, 0)
        finally:
            db.c.close()

    def sources(self, provider, f):
        folder = self.root / "data/kr/canonical"
        if provider == "저장소 목록":
            for m in read(folder / "provincial-gbis-inventory.json")["routes"]:
                if m["adminNm"].startswith("경기도"):
                    yield gbis.entry(m)
        if provider in ("저장소 목록", "TOPIS"):
            for m in read(folder / "bus-candidates.json")["routes"]:
                if m.get("regionId") == "seoul":
                    yield topis.entry(m)
        elif provider == "GBIS":
            yield from gbis.search(next(iter(f["no"]), ""), self.check)
        elif provider == "춘천 BIS":
            yield from chuncheon.search()
        elif provider == "속초 BIS":
            yield from sokcho.search()
        elif provider == "TAGO":
            yield from tago.search(
                self.check, f["city"], f["region"], next(iter(f["no"]), "")
            )
        elif provider == "등록 자료":
            for x in self.cat.routes.values():
                if "_city" in x:
                    yield archive(x)

    def inspect_files(self, sources):
        from collectors.files import inspect

        return inspect(sources, self.check)

    def bulk(self, sources, replace, defaults=None):
        cat = Catalog(self.root)
        db = self.db
        issues = []
        keys = set()
        kept = 0

        def issue(msg):
            if len(issues) < 200:
                db.log(msg)
            issues.append(msg)

        from collectors.files import combine

        groups = combine(sources, defaults or {}, self.check, issue)
        from .subtype_exporter import session

        from collections import defaultdict, Counter

        numbers = defaultdict(list)
        with session(self.root):
            for i, (group, records) in enumerate(groups.items(), 1):
                self.check()
                if i == 1 or i % 10 == 0:
                    self.status.emit(
                        f"일괄 검증 {i} / {len(groups)} · 오류 {len(issues)}",
                        100 * i // len(groups),
                    )
                try:
                    r = local_bis.candidate(group, records)
                    k = key(r)
                    if db.c.execute(
                        "select 1 from items where k=?", (k,)
                    ).fetchone() and (not replace or db.get(k).get("edited")):
                        kept += 1
                        continue
                    existing, exact = cat.match(r)
                    if existing:
                        state, why = (
                            ("기등록" if exact else "중복 의심"),
                            existing["line"]["ko"],
                        )
                    else:
                        state, why = assess(cat, r)
                    if state == "신규":
                        numbers[r["region"], r.get("city"), r["no"]].append(k)
                    with db.c:
                        db.save(r, state, why)
                    keys.add(k)
                except Exception as e:
                    detail = (
                        error(e)
                        if isinstance(e, Problem)
                        else "순서, 좌표, 확인일 또는 경로 형식 확인"
                    )
                    issue(f"노선 묶음 {i} · " + detail)
        with db.c:
            for same in numbers.values():
                if len(same) > 1:
                    db.c.executemany(
                        "update items set status='중복 의심',reason='파일 내 동일 관할·번호' where k=?",
                        [(k,) for k in same],
                    )
        states = Counter(x[2] for x in db.rows() if x[0] in keys)
        ready = states["신규"]
        registered = states["기등록"]
        msg = f"신규 {ready}  ·  기등록 {registered}  ·  검토 {len(keys) - ready - registered}  ·  기존 유지 {kept}  ·  형식 오류 {len(issues)}"
        db.log(msg)
        return dict(keys=keys, msg=msg, issues=issues[:20], ready=ready)

    def search(self, provider, f, new):
        self.cat = Catalog(self.root)
        db = self.db
        n = 0
        keys = []
        for r in self.sources(provider, f):
            self.check()
            if (
                not matches(r, f)
                or new
                and (provider == "등록 자료" or self.cat.match(r)[0])
            ):
                continue
            existing, exact = self.cat.match(r)
            if existing and exact:
                r.setdefault("operator", existing["operator"]["ko"])
                r.setdefault("color", existing.get("color"))
                r.setdefault("name", existing["line"]["ko"])
            db.save(r, fresh=True)
            keys.append(key(r))
            n += 1
            if n % 50 == 0:
                db.c.commit()
                self.status.emit(f"검색 {n:,}건", 0)
        if provider == "춘천 BIS" and not new and not any(f.values()) and keys:
            current = set(keys)
            for x in self.cat.routes.values():
                if x["id"].startswith("kr-bus-chuncheon-"):
                    r = dict(archive(x), provider=provider, id=x["id"].split("-")[-1])
                    if key(r) not in current:
                        db.save(r, fresh=True)
                        db.c.execute(
                            "update items set status='폐선 의심',reason='춘천 전체 운행 목록 누락 · 검토 필요' where k=? and pending=0",
                            (key(r),),
                        )
                        keys.append(key(r))
        db.log(f"{provider} 검색 {n:,}건")
        return set(keys)

    def collect(self, keys, validate=False):
        from .subtype_exporter import session

        with session(self.root):
            return self.collect_rows(keys, validate)

    def collect_rows(self, keys, validate=False):
        db = self.db
        cat = Catalog(self.root)
        fail = 0
        t = time.monotonic()
        if not validate:
            db.queue(keys)
        for i, k in enumerate(keys):
            self.check()
            r = db.get(k)
            provider = r["provider"]
            self.status.emit(
                f"{provider}  {r['no']}번    성공 {i - fail}    실패 {fail}    남은 시간 "
                + (
                    f"{int((time.monotonic() - t) * (len(keys) - i) / i)}초"
                    if i
                    else "계산 중"
                ),
                100 * i // len(keys),
            )
            try:
                if provider == "등록 자료":
                    r = details(cat, cat.routes[r["id"]])
                    state, why = "등록 자료", ""
                else:
                    if not validate and provider in LIVE:
                        if r.get("edited"):
                            raise Problem("수정본 보호 · 데이터 검증 사용")
                        r = LIVE[provider].collect(r)
                    state, why = assess(cat, r)
            except Exception as e:
                fail += 1
                state, why = "수집 실패", error(e)
                db.log(provider + " · " + why)
            with db.c:
                db.save(r, state, why)
        msg = f"처리 {len(keys)}건  ·  실패 {fail}건"
        db.log(msg)
        return msg

    def export(self, keys):
        def stream():
            for i, k in enumerate(keys):
                self.check()
                if i % 10 == 0:
                    self.status.emit(
                        f"신규 변환 {i + 1}/{len(keys)}", i * 70 // len(keys)
                    )
                yield self.db.get(k)
            self.status.emit("canonical 컴파일 및 기존 데이터 비교 중", 75)

        files = publish(self.root, stream())
        self.db.put("files", dict(self.db.config("files", {}), **files))
        with self.db.c:
            self.db.c.executemany(
                "update items set status='동일',reason='등록 완료' where k=?",
                [(k,) for k in keys],
            )
        self.db.log(f"신규 {len(keys)}건 등록")
        return Catalog(self.root)

    def supplement(self, k, i, relation):
        r = self.db.get(k)
        osm.supplement(r, i, relation)
        r["edited"] = True
        self.db.save(r, "데이터 부족", "추정 경로 승인 필요")
        return "지도에서 경로 확인 후 승인하세요"

    def git(self, cmd):
        res = action(self.root, cmd, self.db.config("files", {}))
        if cmd == "새 브랜치":
            self.db.put("files", {})
        self.db.log(cmd + " 완료")
        return {"git": res}


def error(e):
    return (
        str(e)
        if isinstance(e, Problem)
        else type(e).__name__ + " · 입력 자료와 저장소, 연결 상태를 확인하세요"
    )
