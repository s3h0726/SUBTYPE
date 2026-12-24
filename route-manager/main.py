import hashlib
import json
import sys
from collections import Counter
from pathlib import Path

from PySide6.QtCore import QAbstractTableModel, QSettings, Qt, QTimer
from PySide6.QtGui import QColor
from PySide6.QtWidgets import (
    QApplication,
    QColorDialog,
    QComboBox,
    QDialog,
    QDialogButtonBox,
    QFileDialog,
    QFormLayout,
    QHBoxLayout,
    QInputDialog,
    QLabel,
    QLineEdit,
    QListWidget,
    QMainWindow,
    QMessageBox,
    QPlainTextEdit,
    QProgressBar,
    QPushButton,
    QStackedWidget,
    QTableView,
    QVBoxLayout,
    QWidget,
)


from core.catalog import Catalog
from core.database import DB, HOME, secret
from core.jobs import Job, details, error, matches
from ui.mapview import Map
from ui.manual import Manual
from ui.importer import Review
from collectors.files import EXT
from PySide6.QtWidgets import QFrame
from core.database import key

MENUS = [
    "대시보드",
    "노선 관리",
    "신규 노선 탐색",
    "기존 노선 업데이트",
    "노선 편집",
    "지도 미리보기",
    "데이터 검증",
    "GitHub 연동",
    "작업 기록",
    "환경설정",
]


class Model(QAbstractTableModel):
    rows = []
    headers = [
        "상태",
        "지역",
        "시·군",
        "번호",
        "분류",
        "운수회사",
        "출처",
        "공식 ID",
        "검토 사항",
        "처리 시각",
    ]

    def rowCount(self, *a):
        return len(self.rows)

    def columnCount(self, *a):
        return len(self.headers)

    def headerData(self, i, o, role):
        if role == Qt.DisplayRole:
            return self.headers[i] if o == Qt.Horizontal else str(i + 1)

    def data(self, i, role):
        if not i.isValid():
            return
        k, r, s, e, p, t = self.rows[i.row()]
        if role in (Qt.DisplayRole, Qt.ToolTipRole):
            return [
                "대기" if p else s,
                *[
                    r.get(v) or "미확인"
                    for v in [
                        "region",
                        "city",
                        "no",
                        "kind",
                        "operator",
                        "provider",
                        "id",
                    ]
                ],
                e,
                t,
            ][i.column()]
        if role == Qt.ForegroundRole and i.column() == 0:
            return QColor(
                {"신규": "#53ebbf", "수집 실패": "#ff8181", "경로 오류": "#ff9955"}.get(
                    s, "#83b8ff"
                )
            )


def button(box, title, fn):
    b = QPushButton(title)
    b.clicked.connect(lambda: fn())
    box.addWidget(b)
    return b


def row(box):
    h = QHBoxLayout()
    box.addLayout(h)
    return h


def field(box, hint):
    e = QLineEdit()
    e.setPlaceholderText(hint)
    box.addWidget(e)
    return e


class Window(QMainWindow):
    def __init__(self):
        super().__init__()
        self.resize(1330, 850)
        self.setAcceptDrops(True)
        self.queueFiles = []
        self.pendingReview = None
        self.lastReview = None
        self.exportCount = 0
        self.setWindowTitle("SUBTYPE   /   Route Manager")
        self.prefs = self.db = DB()
        self.cat = None
        self.job = None
        self.scope = None
        self.records = []
        w = QWidget()
        self.setCentralWidget(w)
        base = QHBoxLayout(w)
        side = QVBoxLayout()
        base.addLayout(side)
        side.addWidget(QLabel("SUBTYPE  /  RM", objectName="brand"))
        side.setSpacing(10)
        self.nav = QListWidget()
        self.nav.addItems(MENUS)
        self.nav.setFixedWidth(185)
        self.nav.setHorizontalScrollBarPolicy(Qt.ScrollBarAlwaysOff)
        side.addWidget(self.nav)
        box = QVBoxLayout()
        base.addLayout(box, 1)
        top = row(box)
        self.title = QLabel(objectName="title")
        top.addWidget(self.title, 1)
        self.location = QLabel("저장소를 연결해 주세요")
        top.addWidget(self.location)
        button(top, "저장소 선택", self.choose)
        self.pages = QStackedWidget()
        box.addWidget(self.pages, 1)

        def page():
            p = QWidget()
            self.pages.addWidget(p)
            return QVBoxLayout(p)

        dash = page()
        dash.setSpacing(16)
        self.drop = QFrame()
        self.drop.setObjectName("drop")
        panel = QVBoxLayout(self.drop)
        panel.setContentsMargins(30, 24, 30, 26)
        panel.setSpacing(12)
        panel.addWidget(
            QLabel(
                "01   파일 선택      /      02   열 확인과 검증      /      03   신규 노선 등록",
                objectName="step",
            )
        )
        panel.addWidget(QLabel("노선 파일을 여기에 놓으세요", objectName="hero"))
        panel.addWidget(
            QLabel(
                "정류장 표와 도로 경로를 함께 넣을 수 있습니다.   XLSX  ·  CSV  ·  TSV  ·  JSON  ·  XML  ·  GeoJSON"
            )
        )
        h = row(panel)
        button(h, "  파일 선택  →  ", self.file).setObjectName("primary")
        button(h, "표 붙여넣기", self.paste)
        button(h, "빈 양식 저장", self.template)
        h.addStretch()
        dash.addWidget(self.drop)
        cards = row(dash)
        self.values = []
        for label in ["한국 전체 노선", "등록 버스", "등록 가능", "검토 필요"]:
            card = QFrame()
            card.setObjectName("card")
            tile = QVBoxLayout(card)
            tile.addWidget(QLabel(label))
            value = QLabel("—", objectName="number")
            tile.addWidget(value)
            self.values.append(value)
            cards.addWidget(card)
        self.metrics = QLabel(
            "저장소 선택 후 파일을 열면 기존 노선과 자동으로 비교합니다."
        )
        dash.addWidget(self.metrics)
        h = row(dash)
        h.addWidget(QLabel("지역별 등록 버스", objectName="heading"))
        h.addStretch()
        button(h, "작업 목록 열기", self.allrows)
        self.regions = QLabel()
        self.regions.setObjectName("distribution")
        self.regions.setText(
            "처음 시작하시나요?\n\n1. 우측 상단에서 전체 SUBTYPE 저장소 폴더를 선택하세요.\n2. 노선 파일을 여러 개 선택하거나 이 창으로 끌어오세요.\n3. 열을 확인한 뒤 검증된 신규 노선만 등록하세요."
        )
        self.regions.setAlignment(Qt.AlignTop | Qt.AlignLeft)
        dash.addWidget(self.regions)
        table = page()
        self.summary = QLabel(
            "파일을 선택하면 검증된 신규 노선만 등록할 수 있습니다.", objectName="step"
        )
        table.addWidget(self.summary)
        h = row(table)
        button(h, "파일 열기", self.file)
        button(h, "직접 추가", self.manual)
        button(h, "전체 작업", self.allrows)
        button(h, "신규만 보기", lambda: self.showScope(True))
        button(h, "이번 결과", lambda: self.showScope(False))
        self.searchToggle = button(h, "고급 검색  ▾", self.toggleSearch)
        h.addStretch()
        self.bulkButton = button(h, "신규 전체 일괄 등록", self.bulkExport)
        self.bulkButton.setObjectName("primary")
        self.bulkButton.setEnabled(False)
        self.extra = QWidget()
        table.addWidget(self.extra)
        advanced = QVBoxLayout(self.extra)
        advanced.setContentsMargins(0, 0, 0, 0)
        h = row(advanced)
        h.addWidget(QLabel("대한민국"))
        self.source = QComboBox()
        self.source.addItems(
            [
                "저장소 목록",
                "GBIS",
                "TOPIS",
                "춘천 BIS",
                "속초 BIS",
                "TAGO",
                "등록 자료",
            ]
        )
        h.addWidget(self.source)
        self.filters = {
            k: field(h, v)
            for k, v in zip(
                ["region", "city", "operator", "no", "kind"],
                ["광역", "시·군", "회사", "번호", "분류"],
            )
        }
        h = row(advanced)
        for title, fn in [
            ("전국 전체", self.clear),
            ("전체 노선 검색", lambda: self.search(False)),
            ("미등록 노선만 검색", lambda: self.search(True)),
            ("필터 적용", self.filter),
            ("선택 노선 수집", self.collect),
            ("전체 노선 수집", lambda: self.collect(True)),
        ]:
            button(h, title, fn)
        self.extra.hide()
        self.view = QTableView()
        self.model = Model()
        self.view.setModel(self.model)
        self.view.setSelectionBehavior(QTableView.SelectRows)
        self.view.setSelectionMode(QTableView.ExtendedSelection)
        self.view.setAlternatingRowColors(True)
        self.view.verticalHeader().setDefaultSectionSize(32)
        for i, width in enumerate([95, 108, 90, 80, 120, 115, 95, 130, 255, 205]):
            self.view.setColumnWidth(i, width)
        self.view.doubleClicked.connect(lambda *_: self.edit())
        table.addWidget(self.view)
        h = row(table)
        for title, fn in [
            ("전체 선택", self.view.selectAll),
            ("선택 해제", self.view.clearSelection),
            ("실패 노선 재시도", lambda: self.retry(False)),
            ("이어받기", lambda: self.retry(True)),
        ]:
            button(h, title, fn)
        h = row(table)
        for title, fn in [
            ("상세·편집", self.edit),
            ("지도", lambda: self.nav.setCurrentRow(5)),
            ("경로 보완", self.osm),
            ("선택 검증", lambda: self.collect(False, True)),
            ("선택 노선 SUBTYPE에 추가", self.export),
        ]:
            button(h, title, fn)
        mp = page()
        self.map = Map()
        mp.addWidget(self.map)
        h = row(mp)
        h.addWidget(
            QLabel(
                "© OpenStreetMap contributors  ·  파랑 / 주황 방향별   회색 기존   휠 확대"
            )
        )
        button(h, "점 편집", self.drag)
        button(h, "수정 저장", self.saveMap)
        button(h, "목록", lambda: self.nav.setCurrentRow(1))
        git = page()
        git.addWidget(
            QLabel(
                "Git 및 GitHub CLI 로그인 필요   ·   main에서 새 브랜치를 만든 뒤 등록하세요."
            )
        )
        h = row(git)
        for cmd in [
            "상태 확인",
            "새 브랜치",
            "자동 커밋",
            "Push",
            "PR 생성",
            "main 병합",
        ]:
            button(h, cmd, lambda c=cmd: self.git(c))
        self.output = QPlainTextEdit(readOnly=True)
        git.addWidget(self.output)
        self.history = QPlainTextEdit(readOnly=True)
        page().addWidget(self.history)
        settings = page()
        self.repo = QLabel()
        settings.addWidget(self.repo)
        settings.addWidget(
            QLabel("공공데이터포털 TAGO 버스노선정보 서비스 키   ·   Windows DPAPI")
        )
        self.api = field(settings, "키 입력")
        self.api.setEchoMode(QLineEdit.Password)
        button(settings, "키 저장", self.store)
        button(settings, "키 삭제", lambda: secret(""))
        self.types = QListWidget()
        settings.addWidget(self.types)
        self.categories = self.db.config(
            "types",
            [
                "간선버스",
                "지선버스",
                "광역버스",
                "순환버스",
                "마을버스",
                "심야버스",
                "공항버스",
                "일반시내버스",
                "일반좌석버스",
                "직행좌석버스",
                "광역급행버스",
                "경기순환버스",
                "똑버스",
                "시내버스",
                "농어촌버스",
                "급행버스",
                "좌석버스",
                "수요응답형버스",
            ],
        )
        self.types.addItems(self.categories)
        h = row(settings)
        for cmd in ["분류 추가", "분류 수정", "분류 삭제"]:
            button(h, cmd, lambda c=cmd: self.category(c))
        h = row(box)
        self.status = QLabel("준비")
        h.addWidget(self.status, 1)
        self.progress = QProgressBar()
        self.progress.setFixedWidth(130)
        h.addWidget(self.progress)
        button(h, "일시정지 / 계속", self.pause)
        button(h, "수집 중단", self.stop)
        self.nav.currentRowChanged.connect(self.navigate)
        self.nav.setCurrentRow(0)
        self.settings = QSettings("SUBTYPE", "RouteManager")
        root = Path(
            self.settings.value("root", str(Path(__file__).resolve().parents[1]))
        )
        if (root / "data/kr/generated/index.json").exists():
            self.load(root)
        else:
            self.repo.setText("신뢰하는 로컬 SUBTYPE 폴더를 선택하세요")

    def store(self):
        if self.api.text():
            secret(self.api.text().strip())
            self.api.clear()
            self.status.setText("키 저장 완료")

    def category(self, cmd):
        i = self.types.currentRow()
        if cmd != "분류 추가" and i < 0:
            return
        if cmd == "분류 삭제":
            self.categories.pop(i)
        else:
            v, ok = QInputDialog.getText(
                self,
                cmd,
                "분류명",
                text=self.categories[i] if cmd == "분류 수정" else "",
            )
            if not ok or not v.strip():
                return
            if cmd == "분류 수정":
                self.categories[i] = v.strip()
            else:
                self.categories.append(v.strip())
        self.types.clear()
        self.types.addItems(self.categories)
        self.prefs.put("types", self.categories)

    def busy(self):
        return self.job and self.job.isRunning()

    def choose(self):
        if self.busy():
            return
        p = QFileDialog.getExistingDirectory(
            self, "신뢰하는 SUBTYPE 폴더 선택 (저장소 Node 코드 실행)"
        )
        if p:
            self.load(Path(p))

    def load(self, p):
        if not all(
            (p / f).is_file()
            for f in (
                "data/kr/generated/index.json",
                "tools/build-kr-canonical.cjs",
                "tools/lib/kr-road-binding.cjs",
                "js/typing-model.js",
            )
        ):
            self.queueFiles = []
            self.status.setText(
                "SUBTYPE 전체 폴더를 선택하세요. data, tools, js 폴더가 필요합니다."
            )
            return
        self.root = p.resolve()
        self.cat = None
        self.scope = None
        self.records = []
        self.folder = HOME / hashlib.sha256(str(self.root).encode()).hexdigest()[:14]
        self.db = DB(self.folder)
        self.location.setText("저장소 읽는 중…")
        self.lastReview = None
        self.summary.setText("파일을 선택하면 기존 노선과 비교합니다.")
        self.repo.setText(str(p))
        self.model.beginResetModel()
        self.model.rows = []
        self.model.endResetModel()
        self.settings.setValue("root", str(p))
        self.start(lambda: Catalog(self.root), initial=True)

    def start(self, task, initial=False, **kw):
        if self.busy():
            return self.status.setText("진행 중인 작업을 먼저 완료하세요")
        if not initial and not self.cat:
            return self.status.setText("저장소 선택 필요")
        self.exportCount = len(kw.get("keys", [])) if task == "export" else 0
        j = self.job = Job(self.root, None, **kw)
        j.folder = self.folder
        j.task = task if initial else getattr(j, task)
        j.status.connect(self.updateStatus)
        j.result.connect(self.done)
        j.finished.connect(self.afterJob)
        self.updateStatus("처리 중…", 0)
        j.start()

    def afterJob(self):
        self.refresh()
        if self.pendingReview is not None:
            obj = self.pendingReview
            self.pendingReview = None
            QTimer.singleShot(0, lambda: self.review(obj))
        elif self.cat and self.queueFiles:
            sources = self.queueFiles
            self.queueFiles = []
            QTimer.singleShot(0, lambda: self.importMany(sources))
        elif not self.cat:
            self.location.setText("저장소 확인 필요")

    def updateStatus(self, msg, n):
        if (
            n == 0
            and self.job
            and getattr(self.job.task, "__name__", "") == "bulk"
            and msg != "처리 중…"
        ):
            self.summary.setText(msg)
        self.status.setText(msg[:74])
        self.status.setToolTip(msg)
        self.progress.setValue(n)

    def done(self, obj):
        if isinstance(obj, Catalog):
            self.cat = obj
            self.location.setText("●  " + self.root.name[:45])
            self.location.setToolTip(str(self.root))
            if self.exportCount and self.nav.currentRow() != 1:
                self.nav.setCurrentRow(1)
            if self.exportCount:
                self.summary.setText(
                    f"등록 완료  ·  {self.exportCount}개 신규 노선을 로컬 저장소에 추가했습니다."
                )
                self.updateStatus(self.summary.text(), 100)
            else:
                self.updateStatus("저장소 로드 완료", 100)
        if isinstance(obj, dict) and "tables" in obj:
            self.pendingReview = obj
            self.updateStatus("파일 분석 완료", 100)
            return
        if isinstance(obj, set):
            self.scope = obj
            self.updateStatus(f"검색 {len(obj):,}건", 100)
        if isinstance(obj, dict) and "keys" in obj:
            self.lastReview = self.scope = obj["keys"]
            self.nav.setCurrentRow(1)
            self.summary.setText(obj["msg"])
            self.summary.setToolTip("\n".join(obj["issues"]))
            if obj["issues"]:
                QTimer.singleShot(
                    0,
                    lambda: QMessageBox.warning(
                        self,
                        "일부 자료를 읽지 못했습니다",
                        obj["msg"] + "\n\n" + "\n".join(obj["issues"][:6]),
                    ),
                )
            self.updateStatus(obj["msg"], 100)
            return
        if isinstance(obj, dict):
            self.output.setPlainText(obj["git"])
            self.updateStatus("Git 작업 완료", 100)

    def pause(self):
        if self.busy():
            if self.job.pause.is_set():
                self.job.pause.clear()
            else:
                self.job.pause.set()
                self.status.setText("현재 요청 후 일시정지")

    def stop(self):
        if self.busy():
            self.job.requestInterruption()

    def closeEvent(self, e):
        if self.busy():
            self.stop()
            self.status.setText("현재 작업이 끝난 뒤 종료하세요")
            e.ignore()

    def navigate(self, i):
        self.title.setText(MENUS[i])
        self.pages.setCurrentIndex([0, 1, 1, 1, 1, 2, 1, 3, 4, 5][i])
        if i == 5:
            QTimer.singleShot(10, self.preview)
        elif i in (0, 2, 3, 8) or self.model.rows == [] or i in (1, 4, 6):
            self.refresh()

    def refresh(self):
        rows = self.db.rows()
        count = Counter(r[2] for r in rows)
        i = self.nav.currentRow()
        if i == 8:
            self.history.setPlainText(
                "\n".join(
                    "   ".join(r)
                    for r in self.db.c.execute(
                        "select * from log order by rowid desc limit 2000"
                    )
                )
            )
        if i == 0:
            if not self.cat:
                for v in self.values:
                    v.setText("—")
                self.metrics.setText("로컬 SUBTYPE 저장소를 선택하세요")
                return
            for v, n in zip(
                self.values,
                [
                    len(self.cat.routes),
                    sum(self.cat.count.values()),
                    count["신규"],
                    sum(
                        count[x]
                        for x in ["중복 의심", "데이터 부족", "경로 오류", "변경"]
                    ),
                ],
            ):
                v.setText(f"{n:,}")
            self.metrics.setText(
                f"변경 {count['변경']}   ·   폐선 의심 {count['폐선 의심']}   ·   실패 {count['수집 실패']}   ·   대기 {sum(x[4] for x in rows)}"
            )
            from html import escape

            cells = [
                f'<td width="33%"><span style="color:#cadbf1">{escape(str(name))}</span> &nbsp; <b style="color:#78dfce">{num:,}</b></td>'
                for name, num in self.cat.count.most_common()
            ]
            table = "".join(
                "<tr>" + "".join(cells[n : n + 3]) + "</tr>"
                for n in range(0, len(cells), 3)
            )
            self.regions.setText(
                '<table width="100%" cellpadding="6">'
                + table
                + "</table><br>최근 작업 &nbsp; "
                + max([r[-1] for r in rows], default="기록 없음")
            )
            return
        if i == 5:
            return
        if i == 2:
            rows = [r for r in rows if r[2] == "신규"]
        elif i == 3:
            rows = [
                r for r in rows if r[2] in ("변경", "중복 의심", "폐선 의심", "동일")
            ]
        elif self.scope is not None:
            rows = [r for r in rows if r[0] in self.scope]
        self.model.beginResetModel()
        self.model.rows = rows
        ready = sum(row[2] == "신규" and not row[4] for row in rows)
        self.bulkButton.setText(f"신규 전체 일괄 등록  ·  {ready:,}")
        self.bulkButton.setEnabled(ready > 0)
        self.model.endResetModel()

    def filtersNow(self):
        return {
            k: [x.strip() for x in e.text().split(",") if x.strip()]
            for k, e in self.filters.items()
        }

    def clear(self):
        for e in self.filters.values():
            e.clear()

    def allrows(self):
        self.summary.setText("저장된 전체 작업")
        self.scope = None
        self.nav.setCurrentRow(1)
        self.refresh()

    def filter(self):
        f = self.filtersNow()
        self.scope = {r[0] for r in self.db.rows() if matches(r[1], f)}
        self.nav.setCurrentRow(1)
        self.refresh()

    def search(self, new):
        self.summary.setText("고급 검색 결과")
        self.nav.setCurrentRow(1)
        self.start(
            "search", provider=self.source.currentText(), f=self.filtersNow(), new=new
        )

    def manual(self):
        if not self.cat or self.busy():
            return self.status.setText("저장소 로드 후 다시 시도하세요")
        d = Manual(self, self.categories)
        if d.exec():
            k = key(d.record)
            if self.db.c.execute(
                "select 1 from items where k=?", (k,)
            ).fetchone() and not self.confirm("이 ID의 직접 입력 작업본을 교체할까요"):
                return
            self.nav.setCurrentRow(1)
            self.scope = {k}
            self.save(k, d.record)

    def template(self):
        from collectors.local_bis import KOREAN

        path = QFileDialog.getSaveFileName(
            self, "빈 양식 저장", "SUBTYPE.csv", "CSV (*.csv)"
        )[0]
        if path:
            try:
                Path(path).write_text(",".join(KOREAN) + "\n", encoding="utf-8-sig")
            except OSError:
                self.status.setText("저장 위치 확인")

    def paste(self):
        text = QApplication.clipboard().text()
        if not text.strip():
            return self.status.setText("제목 행과 데이터를 먼저 복사하세요")
        if self.confirm(f"클립보드의 표 {len(text.splitlines())}줄을 읽을까요"):
            self.importMany([text])

    def toggleSearch(self):
        self.extra.setVisible(not self.extra.isVisible())
        self.searchToggle.setText(
            "고급 검색  ▴" if self.extra.isVisible() else "고급 검색  ▾"
        )

    def showScope(self, only):
        self.nav.setCurrentRow(1)
        self.scope = self.lastReview
        if self.lastReview is None and not only:
            self.scope = set()
            self.summary.setText("먼저 노선 파일을 선택하세요.")
            self.refresh()
            return
        if only:
            self.scope = {
                x[0]
                for x in self.db.rows()
                if x[2] == "신규" and (self.scope is None or x[0] in self.scope)
            }
        self.refresh()
        self.summary.setText(
            f"{'등록 가능' if only else '가져오기 결과'}  ·  {len(self.model.rows):,}건"
        )

    def dragEnterEvent(self, event):
        if event.mimeData().hasUrls() and all(
            u.isLocalFile() and Path(u.toLocalFile()).suffix.lower() in EXT
            for u in event.mimeData().urls()
        ):
            event.acceptProposedAction()

    def dropEvent(self, event):
        event.acceptProposedAction()
        self.importMany([Path(u.toLocalFile()) for u in event.mimeData().urls()])

    def file(self):
        paths = QFileDialog.getOpenFileNames(
            self,
            "노선 파일 선택",
            "",
            "노선 자료 (*.xlsx *.csv *.tsv *.xml *.json *.geojson)",
        )[0]
        if paths:
            self.importMany([Path(p) for p in paths])

    def importMany(self, sources):
        if self.busy():
            return self.status.setText("진행 중인 작업이 있습니다")
        if not self.cat:
            self.queueFiles = sources
            self.choose()
            if not self.busy():
                self.queueFiles = []
            return
        self.start("inspect_files", sources=sources)

    def review(self, obj):
        if not obj["tables"]:
            QMessageBox.warning(
                self,
                "파일 확인",
                "\n".join(obj["issues"][:8]) or "가져올 표가 없습니다",
            )
            return
        dialog = Review(self, obj["tables"], obj["issues"])
        if dialog.exec():
            self.nav.setCurrentRow(1)
            self.extra.hide()
            self.searchToggle.setText("고급 검색  ▾")
            self.lastReview = self.scope = set()
            self.refresh()
            self.summary.setText("파일의 노선과 기존 카탈로그를 비교하고 있습니다…")
            self.start(
                "bulk",
                sources=obj["tables"],
                replace=dialog.replace.isChecked(),
                defaults=dialog.defaults,
            )

    def bulkExport(self):
        keys = [r[0] for r in self.model.rows if r[2] == "신규" and not r[4]]
        if not keys:
            return self.status.setText("현재 목록에 등록 가능한 신규 노선이 없습니다")
        if self.confirm(
            f"현재 목록 {len(self.model.rows)}건 중 검증된 신규 {len(keys)}건을 일괄 등록"
        ):
            self.start("export", keys=keys)

    def selected(self):
        keys = [
            self.model.rows[i.row()][0]
            for i in self.view.selectionModel().selectedRows()
        ]
        if not keys:
            self.status.setText("목록에서 노선을 선택하세요")
        return keys

    def collect(self, all=False, validate=False):
        keys = [r[0] for r in self.model.rows] if all else self.selected()
        if keys:
            self.start("collect", keys=keys, validate=validate)

    def retry(self, resume):
        keys = [
            r[0] for r in self.db.rows() if (r[4] if resume else r[2] == "수집 실패")
        ]
        if keys:
            self.allrows()
            self.start("collect", keys=keys)
        else:
            self.status.setText("남은 작업 없음")

    def export(self):
        keys = self.selected()
        chosen = set(keys)
        if (
            keys
            and all(x[2] == "신규" for x in self.model.rows if x[0] in chosen)
            and self.confirm(f"{len(keys)}건 백업 및 등록 진행")
        ):
            self.start("export", keys=keys)
        else:
            self.status.setText("검증된 신규 노선만 선택하세요")

    def confirm(self, msg):
        return QMessageBox.question(self, "확인", msg + "?") == QMessageBox.Yes

    def git(self, c):
        if c == "상태 확인" or self.confirm(c + " 실행"):
            self.start("git", cmd=c)

    def edit(self):
        keys = self.selected()
        if not keys or self.busy():
            return
        k = keys[0]
        r = self.db.get(k)
        d = QDialog(self)
        d.resize(700, 650)
        d.setWindowTitle("노선 정보 및 원본 비교")
        form = QFormLayout(d)
        inputs = {}
        for fieldname, title in zip(
            ["name", "operator", "kind", "color", "license"],
            ["한글명", "운수회사", "분류", "RGB", "확인한 이용 조건"],
        ):
            if fieldname == "kind":
                v = QComboBox()
                v.setEditable(True)
                v.addItems(self.categories)
                v.setCurrentText(r.get(fieldname) or "")
            else:
                v = QLineEdit(r.get(fieldname) or "")
            inputs[fieldname] = v
            form.addRow(title, v)

        def paint():
            c = QColorDialog.getColor()
            if c.isValid():
                inputs["color"].setText(c.name())

        b = QPushButton("색상 선택")
        b.clicked.connect(paint)
        form.addRow(b)
        x = self.cat.match(r)[0] if self.cat else None
        text = QPlainTextEdit(readOnly=True)
        text.setPlainText(
            json.dumps({"기존": x, "수집": r}, ensure_ascii=False, indent=2)
        )
        form.addRow(text)
        buttons = QDialogButtonBox(QDialogButtonBox.Cancel)
        buttons.rejected.connect(d.reject)
        if r.get("dirs") and r["provider"] != "등록 자료":
            buttons.addButton("저장 후 재검증", QDialogButtonBox.AcceptRole)
            buttons.accepted.connect(d.accept)
        form.addRow(buttons)
        if d.exec():
            for n, v in inputs.items():
                r[n] = (v.currentText() if n == "kind" else v.text()).strip()
            r["edited"] = True
            if r.get("estimate"):
                r["approved"] = self.confirm("검토한 추정 경로 승인")
            self.save(k, r)

    def save(self, k, r):
        with self.db.c:
            self.db.save(r, "데이터 부족", "검증 대기")
        self.start("collect", keys=[k], validate=True)

    def preview(self):
        self.records = []
        self.editkey = None
        self.map.drawRoutes([])
        try:
            keys = self.selected()
            if len(keys) > 20:
                return self.status.setText("지도는 한 번에 최대 20개 선택")
            for k in keys:
                r = self.db.get(k)
                if not r.get("dirs"):
                    continue
                x = self.cat.match(r)[0]
                if x:
                    self.records.append((details(self.cat, x), True))
                self.records.append((r, False))
                if len(keys) == 1 and r["provider"] != "등록 자료":
                    self.editkey = k
            if not self.records:
                self.status.setText("상세 수집을 완료한 노선을 선택하세요")
            self.map.drawRoutes(self.records)
        except Exception as e:
            self.status.setText(error(e))

    def drag(self):
        if self.editkey:
            self.map.drawRoutes(self.records, True, False)
        else:
            self.status.setText("편집할 수집 노선 한 개 선택 필요")

    def saveMap(self):
        if (
            self.editkey
            and not self.busy()
            and self.confirm("수정 경로를 추정으로 저장")
        ):
            r = self.records[-1][0]
            r.update(edited=True, estimate=True, approved=False)
            self.save(self.editkey, r)
            self.editkey = None

    def osm(self):
        keys = self.selected()
        if not keys:
            return
        r = self.db.get(keys[0])
        dirs = r.get("dirs", [])
        if not dirs:
            return self.status.setText("정류장 수집 필요")
        i, ok = QInputDialog.getInt(
            self, "방향 선택", "방향 순번 (1부터)", 1, 1, len(dirs)
        )
        if ok:
            rel, ok = QInputDialog.getText(
                self, "경로 보완", "OSM relation ID 또는 빈칸으로 로컬 OSRM 사용"
            )
            if ok:
                self.start("supplement", k=keys[0], i=i - 1, relation=rel)


def main():
    app = QApplication(sys.argv)
    app.setStyle("Fusion")
    from PySide6.QtGui import QFontDatabase
    import os

    if "Malgun Gothic" not in QFontDatabase.families():
        for filename in ("malgun.ttf", "malgunbd.ttf"):
            QFontDatabase.addApplicationFont(
                str(Path(os.environ.get("WINDIR", "C:/Windows")) / "Fonts" / filename)
            )
    app.setStyleSheet(
        """QWidget{background:#101723;color:#e3eaf7;font:10pt 'Malgun Gothic'} QListWidget,QPlainTextEdit,QTableView{background:#151f2f;alternate-background-color:#192538;border:1px solid #283447;selection-background-color:#275ca2} QListWidget::item{padding:13px} QListWidget::item:selected{background:#21497b;color:#fff} QLineEdit,QComboBox,QPushButton,QHeaderView::section{padding:8px;background:#21314a;border:1px solid #354665;border-radius:5px} QPushButton:hover{background:#285399} QLabel#title{font:bold 16pt 'Malgun Gothic';padding:14px;color:#75dada} QLabel#metrics{font:bold 14pt 'Malgun Gothic';padding:22px;background:#203353;border-radius:12px} QProgressBar::chunk{background:#27bcad} QToolTip{background:#142238;color:white}"""
    )
    app.setStyleSheet(
        app.styleSheet()
        + """
    QWidget {font:10pt 'Malgun Gothic'; background:#0c1320}
    QFrame#card,QFrame#drop {background:#152338;border:1px solid #2b405e;border-radius:14px}
    QFrame#drop {background:#112c36;border:2px dashed #338386}
    QLabel {background:transparent;color:#abc1d8}
    QLabel#brand {font:bold 14pt "Malgun Gothic";color:#75dada;padding:14px 8px;}
    QLabel#hero {font:bold 21pt 'Malgun Gothic';color:#f3ffff}
    QLabel#heading {font:bold 13pt 'Malgun Gothic';color:#ecf6ff}
    QLabel#step {font:bold 10pt 'Malgun Gothic';color:#66ded0;padding:5px}
    QLabel#distribution {background:#142034;border-radius:12px;padding:12px}
    QLabel#number {font:bold 18pt 'Malgun Gothic';color:#edffff}
    QPushButton {border-radius:7px;padding:8px 12px}
    QPushButton#primary {background:#5ce0ca;color:#082930;font-weight:bold;border:none;padding:10px 17px}
    QPushButton#primary:hover {background:#92f7e4}
    QListWidget {border:none;background:#101c2c}
    QListWidget::item {padding:12px;margin:2px;border-radius:6px}
    QListWidget::item:selected {background:#204452;color:#84f6e5}
    QTableView {gridline-color:#243248}
    """
    )
    w = Window()
    w.show()
    if "--smoke" in sys.argv:
        from core.subtype_exporter import BASE, NODE
        import subprocess

        assert (BASE / "bridge.cjs").is_file()
        assert subprocess.check_output(
            [NODE, "--version"], creationflags=subprocess.CREATE_NO_WINDOW
        ).startswith(b"v")
        Manual(w, w.categories)

        from collectors.files import table
        from openpyxl import Workbook

        Workbook().close()
        Review(w, [table("열 확인", [{"노선ID": ""}])], [])
        QTimer.singleShot(1200, app.quit)
    sys.exit(app.exec())


if __name__ == "__main__":
    main()
