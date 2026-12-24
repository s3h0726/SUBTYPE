import hashlib
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from pathlib import Path

from collectors.net import Problem

from .catalog import REGIONS, Catalog, read
from .database import HOME

BASE = Path(__file__).resolve().parent.parent
NODE = str(BASE / "node.exe") if getattr(sys, "frozen", False) else "node"


def run(root, args, data=None):
    res = subprocess.run(
        [NODE, "--max-old-space-size=12288", *args],
        cwd=root,
        input=json.dumps(data).encode(),
        capture_output=True,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
        timeout=1800,
    )
    if res.returncode:
        raise Problem(
            "Node 실행 실패 · 저장소 파일, 기존 canonical 검증 및 메모리 확인"
        )
    return res.stdout


from contextlib import contextmanager
from contextvars import ContextVar

worker = ContextVar("node_worker", default=None)


@contextmanager
def session(root):
    with subprocess.Popen(
        [NODE, BASE / "bridge.cjs", "--stream"],
        cwd=root,
        stdin=subprocess.PIPE,
        stdout=subprocess.PIPE,
        stderr=subprocess.DEVNULL,
        creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
    ) as proc:
        token = worker.set(proc)
        try:
            yield
        finally:
            worker.reset(token)
            proc.stdin.close()
            try:
                proc.wait(timeout=5)
            except subprocess.TimeoutExpired:
                proc.kill()


def convert(root, r):
    for k in (
        "region",
        "id",
        "no",
        "operator",
        "kind",
        "license",
        "url",
        "time",
        "dirs",
    ):
        if not r.get(k):
            from collectors.local_bis import COLUMNS, KOREAN

            raise Problem("미확인 · " + dict(zip(COLUMNS, KOREAN)).get(k, k))
    if r["region"] not in REGIONS:
        raise Problem("관할 광역자치단체 확인")
    if not re.fullmatch(r"https://[\w.-]+(?:/[\w./%-]*)?", r["url"]):
        raise Problem("키 없는 공식 HTTPS URL 필요")
    if r["provider"] in ("공공파일", "직접 입력") and not r.get("sourceDate"):
        raise Problem("운행 근거 날짜 필요")
    if r.get("color") and not re.fullmatch("#[a-fA-F0-9]{6}", r["color"]):
        raise Problem("RGB 형식 확인")
    for d in r["dirs"]:
        if (
            not d["direction"]
            or len(d["stops"]) < 2
            or not all(s["id"] and s["name"] for s in d["stops"])
        ):
            raise Problem("방향·정류장 확인")
        if not (d["path"] or r.get("combined")):
            raise Problem("경로 누락")
    if r.get("estimate") and not r.get("approved"):
        raise Problem("추정 경로 승인 필요")
    data = dict(r, regionId=REGIONS[r["region"]])
    proc = worker.get()
    if proc:
        proc.stdin.write(json.dumps(data, allow_nan=False).encode() + b"\n")
        proc.stdin.flush()
        route = json.loads(proc.stdout.readline())
    else:
        route = json.loads(run(root, [BASE / "bridge.cjs"], data))
    if "error" in route:
        raise Problem("경로 또는 형식 · " + route["error"][:110])
    return route


def assess(cat, r):
    try:
        return cat.compare(r, convert(cat.root, r))
    except Problem as e:
        return (
            "경로 오류" if "경로" in str(e) and "승인" not in str(e) else "데이터 부족",
            str(e),
        )


def digest(p):
    if not p.exists():
        return None
    with p.open("rb") as stream:
        return hashlib.file_digest(stream, "sha256").hexdigest()


def install(root, stage, names, backup, expected):
    changed = [n for n in names if digest(stage / n) != expected.get(n)]
    for n in changed:
        if (root / n).resolve() != root.resolve() / n or digest(
            root / n
        ) != expected.get(n):
            raise Problem("로컬 파일 변경 감지")
        if (root / n).exists():
            (backup / n).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(root / n, backup / n)
    (backup / "manifest.json").write_text(json.dumps(changed), encoding="utf8")
    applied = []
    try:
        for n in changed:
            p = root / n
            p.parent.mkdir(parents=True, exist_ok=True)
            with tempfile.NamedTemporaryFile(dir=p.parent, delete=False) as f:
                tmp = Path(f.name)
            try:
                shutil.copyfile(stage / n, tmp)
                if digest(p) != expected.get(n):
                    raise Problem("동시 수정 감지")
                os.replace(tmp, p)
                applied.append(n)
            finally:
                tmp.unlink(missing_ok=True)
    except BaseException:
        for n in reversed(applied):
            if (backup / n).exists():
                shutil.copy2(backup / n, root / n)
            else:
                (root / n).unlink()
        raise
    return {n: digest(root / n) for n in changed}


def publish(root, rows):
    root = root.resolve()
    cat = Catalog(root)
    batches = {}
    ids = set()
    seen = set()
    if read(root / "data/kr/publication-policy.json")["mode"] != "canonical":
        raise Problem("canonical 공개 정책 확인 필요")
    with tempfile.TemporaryDirectory(dir=HOME) as folder:
        stage = Path(folder)
        (stage / "data/kr/canonical").mkdir(parents=True)
        with session(root):
            for r in rows:
                if cat.match(r)[0]:
                    raise Problem("기존 또는 중복 의심 노선 제외 필요")
                x = convert(root, r)
                uid = x["id"]
                k = (r["region"], r.get("city"), r["no"])
                if uid in ids or uid in cat.routes or k in seen:
                    raise Problem("동일 지역·번호 또는 ID 충돌 · " + r["no"])
                seen.add(k)
                ids.add(uid)
                area = x["regionId"]
                body = json.dumps(x, ensure_ascii=False, separators=(",", ":")).encode()
                if len(body) > 40000000:
                    raise Problem("단일 노선 파일 크기 초과")
                state = batches.get(area)
                if not state or state[1] + len(body) > 40000000:
                    n = f"data/kr/canonical/manager-{area}-{hashlib.sha256(uid.encode()).hexdigest()[:16]}-batch.json"
                    if (root / n).exists():
                        raise Problem("지역 파일 충돌")
                    state = batches[area] = [n, 0]
                with (stage / state[0]).open("ab") as stream:
                    stream.write(b"," if state[1] else b'{"schemaVersion":2,"routes":[')
                    stream.write(body)
                state[1] += len(body) + 1
        if not ids:
            raise Problem("신규 노선 선택 필요")
        outputs = [
            "data/kr/generated/index.json",
            "reports/kr-rebuild/catalog-validation.json",
            "data/kr/publication-policy.json",
            "js/korea-index-data.js",
        ]
        expected = {n: digest(root / n) for n in outputs}
        for p in (stage / "data/kr/canonical").glob("*-batch.json"):
            with p.open("ab") as stream:
                stream.write(b"]}\n")
            outputs.append(p.relative_to(stage).as_posix())

        def copy(p):
            dst = stage / p.relative_to(root)
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(p, dst)

        for p in [
            root / "tools/build-kr-canonical.cjs",
            root / "js/feature-flags.js",
            root / "js/typing-model.js",
            root / outputs[0],
            *list((root / "tools/lib").glob("kr-*.cjs")),
            *list((root / "data/kr/canonical").glob("*-batch.json")),
        ]:
            copy(p)
        for n in [
            "data/kr/canonical/arex-short-turns.json",
            "data/kr/v2/source/osm-ways.json",
            "data/kr/physical/suseo-pyeongtaek.json",
        ]:
            if (root / n).exists():
                copy(root / n)
        old = read(stage / outputs[0])["routes"]
        for x in old:
            if not re.fullmatch(
                "data/kr/generated/routes/kr-[a-z0-9-]+.json", x["lazySource"]
            ):
                raise Problem("카탈로그 경로 오류")
            copy(root / x["lazySource"])
        run(stage, ["tools/build-kr-canonical.cjs", "--publish"])
        run(stage, [BASE / "bridge.cjs"], dict(verify=list(ids)))
        new = {x["id"]: x for x in read(stage / outputs[0])["routes"]}
        if len(new) != len(old) + len(ids) or any(new.get(x["id"]) != x for x in old):
            raise Problem("기존 카탈로그 변경 차단")
        for uid in ids:
            n = new[uid]["lazySource"]
            if (root / n).exists():
                raise Problem("파일 충돌")
            outputs.append(n)
        backup = Path(tempfile.mkdtemp(prefix="backup-", dir=HOME))
        return install(root, stage, outputs, backup, expected)
