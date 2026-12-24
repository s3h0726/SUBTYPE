"""Create a candidate from user-supplied official records, without synthesizing stops."""

import csv, io, math
from pathlib import Path
from PySide6.QtWidgets import (
    QDialog,
    QFormLayout,
    QLineEdit,
    QComboBox,
    QDialogButtonBox,
    QPlainTextEdit,
    QTabWidget,
    QWidget,
    QVBoxLayout,
    QPushButton,
    QFileDialog,
    QMessageBox,
    QLabel,
)
from core.catalog import REGIONS, read
from collectors.net import stop, finish, Problem


def direction(name, text, path):
    rows = []
    for row in csv.reader(
        io.StringIO(text.strip()), delimiter="\t" if "\t" in text else ","
    ):
        if not row:
            continue
        if len(row) != 4:
            raise Problem("한 행에 정류장 ID, 이름, 위도, 경도 네 열을 입력하세요.")
        s = stop(*[v.strip() for v in row])
        if (
            not s["id"]
            or not s["name"]
            or not (32 <= s["lat"] <= 39.5 and 124 <= s["lon"] <= 132)
        ):
            raise Problem("정류장 ID, 이름, 국내 좌표를 확인하세요.")
        rows.append(s)
    if len(rows) < 2:
        raise Problem("운행 순서대로 정류장을 두 개 이상 입력하세요.")
    if path and (
        len(path) <= len(rows)
        or any(not (32 <= lat <= 39.5 and 124 <= lon <= 132) for lat, lon in path)
    ):
        raise Problem("실제 도로 형상과 좌표계를 확인하세요.")
    return dict(direction=name, stops=rows, path=path)


class Manual(QDialog):
    def __init__(self, parent, types):
        super().__init__(parent)
        self.resize(700, 740)
        self.setWindowTitle("공식 자료로 직접 추가")
        form = QFormLayout(self)
        self.fields = {}
        for k, title in zip(
            "region city id no name operator kind url sourceDate license".split(),
            [
                "광역자치단체",
                "시·군·구",
                "공식 노선 ID",
                "노선번호",
                "한글 표시명",
                "운수회사",
                "분류",
                "공식 자료 URL (HTTPS)",
                "운행 확인일 (YYYY-MM-DD)",
                "이용 조건",
            ],
        ):
            if k in ("region", "kind"):
                v = QComboBox()
                v.addItems(list(REGIONS) if k == "region" else types)
                v.setEditable(k == "kind")
                v.setCurrentIndex(-1)
            else:
                v = QLineEdit()
            self.fields[k] = v
            form.addRow(title, v)
        form.addRow(
            QLabel(
                "정류장 ID, 이름, 위도, 경도 순서로 표에서 복사하세요. 첫 줄부터 정류장 한 개씩 입력합니다."
            )
        )
        tabs = QTabWidget()
        form.addRow(tabs)
        self.dirs = []
        for name, title in [("up", "상행 · 단방향"), ("down", "하행")]:
            w = QWidget()
            tabs.addTab(w, title)
            box = QVBoxLayout(w)
            e = QPlainTextEdit()
            box.addWidget(e)
            b = QPushButton("공식 경로 GeoJSON 선택 · WGS84 LineString")
            box.addWidget(b)
            path = []
            self.dirs.append((name, e, path))
            b.clicked.connect(lambda _, p=path, b=b: self.attach(p, b))
        buttons = QDialogButtonBox(QDialogButtonBox.Save | QDialogButtonBox.Cancel)
        buttons.accepted.connect(self.submit)
        buttons.rejected.connect(self.reject)
        form.addRow(buttons)

    def attach(self, path, b):
        file = QFileDialog.getOpenFileName(
            self, "방향별 도로 형상", filter="GeoJSON (*.geojson *.json)"
        )[0]
        if not file:
            return
        try:
            obj = read(Path(file))
            if obj["type"] == "FeatureCollection" and len(obj["features"]) == 1:
                obj = obj["features"][0]
            if obj["type"] == "Feature":
                obj = obj["geometry"]
            if obj["type"] != "LineString":
                raise ValueError()
            pts = [[float(y), float(x)] for x, y in obj["coordinates"]]
            if not pts or not all(math.isfinite(v) for pt in pts for v in pt):
                raise ValueError()
            path[:] = pts
            b.setText(f"{Path(file).name} · {len(pts)}점")
        except Exception:
            QMessageBox.warning(self, "형상", "한 방향의 LineString 파일을 선택하세요.")

    def submit(self):
        from datetime import date

        try:
            meta = {
                k: (v.currentText() if isinstance(v, QComboBox) else v.text()).strip()
                for k, v in self.fields.items()
            }
            if not all(meta[k] for k in ["region", "id", "no", "url"]):
                raise Problem("지역, 공식 ID, 번호, 자료 URL은 필수입니다.")
            if not meta["url"].startswith("https://") or any(
                c in meta["url"] for c in "?#@"
            ):
                raise Problem("인증 정보와 쿼리를 제외한 공식 HTTPS 주소를 입력하세요.")
            if (
                meta["sourceDate"]
                and date.fromisoformat(meta["sourceDate"]) > date.today()
            ):
                raise Problem("확인일이 미래입니다.")
            dirs = [
                direction(n, e.toPlainText(), p)
                for n, e, p in self.dirs
                if e.toPlainText().strip() or p
            ]
            self.record = finish(
                dict(meta, provider="직접 입력"), meta["url"], meta["license"], dirs
            )
            self.accept()
        except Exception as e:
            QMessageBox.warning(
                self,
                "입력 확인",
                str(e)
                if isinstance(e, Problem)
                else "날짜 또는 좌표 형식을 확인하세요.",
            )
