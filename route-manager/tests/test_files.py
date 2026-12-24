import csv, json, shutil, tempfile, unittest
from pathlib import Path
from unittest.mock import patch
from openpyxl import Workbook
from test_real import sample, gbis, topis, ROOT
from collectors import files, local_bis
from collectors.net import Problem
from core import subtype_exporter as ex
from core.catalog import Catalog
from core.jobs import Job
from core.database import DB
from datetime import date


def write_workbook(folder):
    wb = Workbook()
    stops = wb.active
    stops.title = "정류장"
    stops.append(
        ["공식 노선 ID", "방향", "정류소순번", "정류소ID", "정류소명", "위도", "경도"]
    )
    meta = wb.create_sheet("목록")
    meta.append(
        [
            "노선ID",
            "시도명",
            "시군구",
            "번호",
            "운수회사",
            "분류",
            "출처URL",
            "이용조건",
            "확인일",
        ]
    )
    features = []
    for module in [gbis, topis]:
        r = sample(module)
        meta.append(
            [
                r["id"],
                r["region"],
                r["city"],
                r["no"],
                r["operator"],
                r["kind"],
                r["url"],
                r["license"],
                date.fromisoformat(r["time"][:10]),
            ]
        )
        canonical = ex.convert(ROOT, r)
        for d, j in zip(r["dirs"], canonical["verifiedJourneys"]):
            for i, s in enumerate(d["stops"]):
                stops.append(
                    [
                        r["id"],
                        d["direction"],
                        i + 1,
                        s["id"],
                        s["name"],
                        s["lat"],
                        s["lon"],
                    ]
                )
            features.append(
                dict(
                    type="Feature",
                    properties={"route_id": r["id"], "방향": d["direction"]},
                    geometry=dict(
                        type="LineString", coordinates=[p[::-1] for p in j["geometry"]]
                    ),
                )
            )
    book = folder / "노선.xlsx"
    wb.save(book)
    wb.close()
    lines = folder / "경로.geojson"
    lines.write_text(
        json.dumps(dict(type="FeatureCollection", features=features)), encoding="utf8"
    )
    return [book, lines]


class FileWorkflow(unittest.TestCase):
    def test_offline_import(self):
        with (
            tempfile.TemporaryDirectory() as f,
            patch(
                "requests.sessions.Session.request",
                side_effect=AssertionError("network"),
            ),
            patch.object(ex, "HOME", Path(f)),
        ):
            folder = Path(f)
            sources = write_workbook(folder)
            result = files.inspect(sources, lambda: None)
            self.assertFalse(result["issues"])
            tables = result["tables"]
            self.assertEqual(
                [t.mode for t in tables], ["정류장", "노선 정보", "경로선"]
            )
            root = folder / "repo"
            for p in [
                ROOT / "tools/build-kr-canonical.cjs",
                ROOT / "js/typing-model.js",
                ROOT / "js/feature-flags.js",
                *(ROOT / "tools/lib").glob("kr-*.cjs"),
            ]:
                target = root / p.relative_to(ROOT)
                target.parent.mkdir(exist_ok=True, parents=True)
                shutil.copy2(p, target)
            (root / "data/kr/generated").mkdir(parents=True)
            index = root / "data/kr/generated/index.json"
            index.write_text('{"routes":[]}')
            (root / "data/kr/publication-policy.json").write_text(
                '{"mode":"canonical"}'
            )
            job = Job(root, None)
            job.db = DB(folder)
            try:
                res = job.bulk(tables, True)
                self.assertEqual(res["ready"], 2, (res, job.db.rows()))
                self.assertEqual(Catalog(root).routes, {})
                self.assertEqual(len(job.export(list(res["keys"])).routes), 2)
                self.assertEqual(job.bulk(tables, True)["ready"], 0)
                self.assertTrue(all(x[2] == "기등록" for x in job.db.rows()))
            finally:
                job.db.c.close()

    def test_common_and_shape_points(self):
        r = sample(gbis)
        d = r["dirs"][0]
        with tempfile.TemporaryDirectory() as f:
            paths = []
            for name, header, rows in [
                (
                    "stops",
                    ["노선ID", "정류장ID", "정류장명", "위도", "경도", "방향", "순번"],
                    [
                        [
                            r["id"],
                            s["id"],
                            s["name"],
                            s["lat"],
                            s["lon"],
                            d["direction"],
                            i,
                        ]
                        for i, s in enumerate(d["stops"])
                    ],
                ),
                (
                    "road",
                    ["route_id", "lat", "lon", "direction", "order"],
                    [
                        [r["id"], p[0], p[1], d["direction"], i]
                        for i, p in enumerate(d["path"])
                    ],
                ),
            ]:
                path = Path(f) / (name + ".csv")
                paths.append(path)
                with path.open("w", newline="", encoding="cp949") as stream:
                    w = csv.writer(stream)
                    w.writerow(header)
                    w.writerows(rows)
            inputs = files.inspect(paths, lambda: None)
            groups = files.combine(
                inputs["tables"], dict(region="경기도"), lambda: None, self.fail
            )
            obj = local_bis.candidate(*next(iter(groups.items())))
            self.assertEqual(obj["dirs"][0]["path"], d["path"])
            broken = inputs["tables"][1]
            broken.rows[0]["direction"] = ""
            errors = []
            self.assertFalse(
                files.combine(
                    inputs["tables"], dict(region="경기도"), lambda: None, errors.append
                )
            )
            self.assertTrue(errors)

    def test_nested(self):
        src = sample(gbis)
        canonical = ex.convert(ROOT, src)
        rows = files.flatten_routes([canonical])
        self.assertEqual(rows[0]["id"], src["id"])
        self.assertEqual(sum(bool(x["path"]) for x in rows), 2)
        self.assertEqual(len(rows), sum(len(d["stops"]) for d in src["dirs"]))
        with self.assertRaises(Problem):
            files.flatten_routes([dict(src, estimate=True)])

    def test_invalid(self):
        with tempfile.TemporaryDirectory() as f:
            p = Path(f) / "empty.json"
            p.write_text("[]")
            self.assertTrue(files.inspect([p], lambda: None)["issues"])
        with self.assertRaises(Problem):
            files.geo_path(dict(type="MultiLineString"))
