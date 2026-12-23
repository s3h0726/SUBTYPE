import gzip, json, shutil, tempfile, unittest, os
from pathlib import Path
from unittest.mock import patch
from core import subtype_exporter as ex
from core.catalog import Catalog, read, payload
from core.database import DB, key
from collectors import topis, gbis
from collectors.net import Problem

ROOT = Path(__file__).resolve().parents[2]
BASE = ROOT / "data/kr/canonical"


def sample(module):
    if module == gbis:
        rid = "240000156"
        folder = "provincial-gbis-source"
        file = "provincial-gbis-inventory.json"
        field = "routeId"
        kinds = ["detail", "geometry"]
    else:
        rid = "119900007"
        folder = "bus-source/topis"
        file = "bus-candidates.json"
        field = "sourceRouteId"
        kinds = ["stops", "geometry"]
    m = next(x for x in read(BASE / file)["routes"] if x.get(field) == rid)
    with patch.object(
        module,
        "fetch",
        side_effect=[
            json.loads(
                gzip.decompress(
                    (BASE / folder / (rid + "-" + k + ".json.gz")).read_bytes()
                )
            )
            for k in kinds
        ],
    ):
        return module.collect(module.entry(m))


class Real(unittest.TestCase):
    def test_manual(self):
        from ui.manual import direction

        r = sample(gbis)
        dirs = []
        for d in r["dirs"]:
            text = "\n".join(
                "\t".join(str(s[k]) for k in ("id", "name", "lat", "lon"))
                for s in d["stops"]
            )
            dirs.append(direction(d["direction"], text, d["path"]))
        r.update(provider="직접 입력", dirs=dirs, sourceDate=r["time"][:10])
        route = ex.convert(ROOT, r)
        self.assertEqual(len(route["verifiedJourneys"]), 2)
        self.assertTrue(Catalog(ROOT).match(r)[1])
        with self.assertRaises(Problem):
            direction("up", text, d["path"][:2])

    def test_catalog(self):
        cat = Catalog(ROOT)
        for m in [gbis, topis]:
            self.assertTrue(cat.match(sample(m))[1])
        self.assertIn("kr-bus-chuncheon-250000100", cat.routes)

    def test_bulk(self):
        import io, csv
        from collectors.local_bis import KOREAN, COLUMNS, group, candidate

        sources = []
        for module in (gbis, topis):
            record = sample(module)
            if record.get("combined"):
                canonical = ex.convert(ROOT, record)
                for d, j in zip(record["dirs"], canonical["verifiedJourneys"]):
                    d["path"] = j["geometry"]
            buf = io.StringIO()
            writer = csv.writer(buf, delimiter="\t")
            writer.writerow(KOREAN)
            for d in record["dirs"]:
                for i, s in enumerate(d["stops"]):
                    row = dict(
                        record,
                        stopName=s["name"],
                        stopId=s["id"],
                        lat=s["lat"],
                        lon=s["lon"],
                        direction=d["direction"],
                        order=i + 1,
                        path=json.dumps(d["path"]) if not i else "",
                        sourceDate=record["time"][:10],
                    )
                    writer.writerow([row.get(k, "") for k in COLUMNS])
            sources.append(buf.getvalue())
        grouped = group(sources, lambda: None, self.fail)
        self.assertEqual(len(grouped), 2)
        with ex.session(ROOT):
            for k, rows in grouped.items():
                r = candidate(k, rows)
                self.assertEqual(len(ex.convert(ROOT, r)["verifiedJourneys"]), 2)
                with self.assertRaisesRegex(Problem, "순번 중복"):
                    candidate(k, rows + rows)

    def test_import(self):
        with (
            tempfile.TemporaryDirectory() as folder,
            patch.object(ex, "HOME", Path(folder)),
        ):
            p = Path(folder) / "repo"
            for f in [
                ROOT / "tools/build-kr-canonical.cjs",
                ROOT / "js/typing-model.js",
                ROOT / "js/feature-flags.js",
                *(ROOT / "tools/lib").glob("kr-*.cjs"),
            ]:
                t = p / f.relative_to(ROOT)
                t.parent.mkdir(parents=True, exist_ok=True)
                shutil.copyfile(f, t)
            (p / "data/kr/generated").mkdir(parents=True)
            (p / "data/kr/generated/index.json").write_text('{"routes":[]}')
            (p / "data/kr/publication-policy.json").write_text('{"mode":"canonical"}')
            twin = Path(folder) / "bulk"
            shutil.copytree(p, twin)
            files = ex.publish(twin, (sample(m) for m in (gbis, topis)))
            self.assertEqual(len(Catalog(twin).routes), 2)
            self.assertEqual(len([f for f in files if f.endswith("-batch.json")]), 2)
            for m in [gbis, topis]:
                r = sample(m)
                self.assertEqual(ex.assess(Catalog(p), r)[0], "신규")
                changed = ex.publish(p, [r])
                self.assertIn("data/kr/generated/index.json", changed)
                cat = Catalog(p)
                self.assertEqual(ex.assess(cat, r)[0], "동일")
                with self.assertRaises(Problem):
                    ex.publish(p, [r])
                x = payload(p, cat.match(r)[0])
                self.assertEqual(len(x["verifiedJourneys"]), 2)
            self.assertEqual(len(Catalog(p).routes), 2)

    def test_hold(self):
        r = sample(gbis)
        r["estimate"] = True
        with self.assertRaisesRegex(Problem, "승인"):
            ex.convert(ROOT, r)
        r["approved"] = True
        r["dirs"][0]["path"] = []
        with self.assertRaisesRegex(Problem, "경로"):
            ex.convert(ROOT, r)

    def test_restore(self):
        with tempfile.TemporaryDirectory() as folder:
            p = Path(folder)
            s = p / "stage"
            s.mkdir()
            b = p / "backup"
            b.mkdir()
            for n in ["a", "b"]:
                (p / n).write_text("before")
                (s / n).write_text("after")
            replace = os.replace

            def fail(tmp, target):
                if target.name == "b":
                    raise OSError()
                replace(tmp, target)

            with patch.object(os, "replace", fail), self.assertRaises(OSError):
                ex.install(
                    p, s, ["a", "b"], b, {n: ex.digest(p / n) for n in ["a", "b"]}
                )
            self.assertEqual((p / "a").read_text(), "before")

    def test_queue(self):
        with tempfile.TemporaryDirectory() as folder:
            db = DB(Path(folder))
            rows = read(ROOT / "data/kr/generated/index.json")["routes"]
            records = [
                dict(provider="등록 자료", id=x["id"], region=x.get("regionKo"))
                for x in rows
            ]
            records.extend(
                gbis.entry(x)
                for x in read(BASE / "provincial-gbis-inventory.json")["routes"]
                if x["adminNm"].startswith("경기도")
            )
            with db.c:
                for r in records:
                    db.save(r)
            db.queue([key(r) for r in records])
            db.c.close()
            d = DB(Path(folder))
            self.assertGreaterEqual(sum(x[4] for x in d.rows()), 10000)
            d.c.close()
