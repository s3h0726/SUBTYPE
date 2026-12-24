from PySide6.QtWidgets import (
    QDialog,
    QLabel,
    QVBoxLayout,
    QHBoxLayout,
    QGridLayout,
    QTableWidget,
    QTableWidgetItem,
    QComboBox,
    QPushButton,
    QLineEdit,
    QCheckBox,
    QMessageBox,
    QAbstractItemView,
    QHeaderView,
)
from collectors.files import LABEL
from core.catalog import REGIONS


class Review(QDialog):
    def __init__(self, parent, tables, issues):
        super().__init__(parent)
        self.tables = tables
        self.resize(940, 715)
        self.setWindowTitle("파일 가져오기  /  열 확인")
        box = QVBoxLayout(self)
        box.setContentsMargins(24, 20, 24, 20)
        box.setSpacing(12)
        box.addWidget(
            QLabel(
                "01    파일 확인     /     02    열 연결     /     03    검증",
                objectName="step",
            )
        )
        box.addWidget(
            QLabel(
                f"{len(tables)}개 표에서 {sum(len(t.rows) for t in tables):,}행을 읽었습니다",
                objectName="heading",
            )
        )
        if issues:
            notice = QLabel("읽지 못한 파일이 있습니다.  " + "   ".join(issues[:2]))
            notice.setWordWrap(True)
            notice.setStyleSheet("color:#ffbd73")
            box.addWidget(notice)
        h = QHBoxLayout()
        box.addLayout(h)
        self.files = QComboBox()
        self.files.addItems(
            [f"{i + 1}. {t.title}  ·  {len(t.rows):,}행" for i, t in enumerate(tables)]
        )
        h.addWidget(self.files, 1)
        h.addWidget(QLabel("표 종류"))
        self.mode = QComboBox()
        self.mode.addItems(["정류장", "노선 정보", "경로점", "경로선", "제외"])
        h.addWidget(self.mode)
        self.hint = QLabel()
        self.hint.setWordWrap(True)
        box.addWidget(self.hint)
        self.grid = QTableWidget()
        self.grid.setEditTriggers(QAbstractItemView.NoEditTriggers)
        self.grid.setAlternatingRowColors(True)
        self.grid.verticalHeader().hide()
        self.grid.horizontalHeader().setSectionResizeMode(QHeaderView.Stretch)
        box.addWidget(self.grid, 1)
        box.addWidget(
            QLabel("공통값  ·  파일에 없는 항목만 채웁니다", objectName="step")
        )
        shared = QGridLayout()
        box.addLayout(shared)
        self.fields = {}
        for i, (field, title) in enumerate(
            [
                ("region", "광역자치단체"),
                ("city", "시·군·구"),
                ("operator", "운수회사"),
                ("kind", "노선 분류"),
                ("url", "공식 HTTPS 출처"),
                ("license", "확인한 이용 조건"),
                ("sourceDate", "운행 확인일"),
            ]
        ):
            if field == "region":
                x = QComboBox()
                x.addItem("파일에서 읽기", "")
                for region in REGIONS:
                    x.addItem(region, region)
            else:
                x = QLineEdit()
                x.setPlaceholderText("YYYY-MM-DD" if field == "sourceDate" else title)
            self.fields[field] = x
            shared.addWidget(x, i // 4, i % 4)
        self.replace = QCheckBox("수정하지 않은 이전 가져오기 자료 갱신")
        self.replace.setChecked(True)
        box.addWidget(self.replace)
        footer = QHBoxLayout()
        box.addLayout(footer)
        footer.addWidget(QLabel("이 단계에서는 저장소를 변경하지 않습니다."))
        footer.addStretch()
        for title, fn in [("취소", self.reject), ("검증 시작  →", self.submit)]:
            b = QPushButton(title)
            b.clicked.connect(fn)
            footer.addWidget(b)
        b.setObjectName("primary")
        self.files.currentIndexChanged.connect(self.showTable)
        self.mode.currentTextChanged.connect(self.helpText)
        self.showTable(0)

    def helpText(self, mode):
        self.tables[self.files.currentIndex()].mode = mode
        self.hint.setText(
            {
                "정류장": "노선 ID, 방향, 순서, 정류장 ID·이름·위경도를 확인하세요. 오른쪽에서 열을 변경할 수 있습니다.",
                "경로점": "도로 위의 점 한 개가 한 행입니다. 노선 ID, 방향, 순서, 위도, 경도를 연결하세요.",
                "경로선": "노선 ID와 방향별로 실제 도로 경로 한 개가 필요합니다. GeoJSON은 경도·위도 순서입니다.",
                "노선 정보": "노선 ID별로 번호·운수회사·분류 등 공통 정보를 연결합니다.",
                "제외": "이 표는 가져오지 않습니다.",
            }[mode]
        )

    def showTable(self, i):
        t = self.tables[i]
        self.mode.setCurrentText(t.mode)
        self.helpText(t.mode)
        grid = self.grid
        grid.clear()
        grid.setRowCount(len(t.headers))
        grid.setColumnCount(4)
        grid.setHorizontalHeaderLabels(
            ["파일의 열", "첫 번째 값", "두 번째 값", "연결할 항목"]
        )
        for n, h in enumerate(t.headers):
            for c, v in enumerate([h, *[row.get(h, "") for row in t.rows[:2]]]):
                text = str(v[:2] if isinstance(v, list) else v)[:100]
                grid.setItem(n, c, QTableWidgetItem(text))
            combo = QComboBox()
            combo.addItem("사용 안 함", "")
            for field, label in LABEL.items():
                combo.addItem(label, field)
            combo.setCurrentIndex(max(0, combo.findData(t.mapping[h])))
            combo.currentIndexChanged.connect(
                lambda _, b=combo, m=t.mapping, k=h: m.__setitem__(k, b.currentData())
            )
            grid.setCellWidget(n, 3, combo)
            grid.setRowHeight(n, 40)

    def submit(self):
        if not any(t.mode == "정류장" for t in self.tables):
            QMessageBox.warning(
                self, "정류장 확인", "정류장 표가 하나 이상 필요합니다."
            )
            return
        for i, t in enumerate(self.tables):
            if t.mode == "제외":
                continue
            mapped = [v for v in t.mapping.values() if v]
            required = {
                "정류장": "id direction order stopId stopName lat lon",
                "경로점": "id direction order lat lon",
                "경로선": "id direction path",
                "노선 정보": "id",
            }[t.mode].split()
            missing = [LABEL[k] for k in required if k not in mapped]
            duplicates = [LABEL[k] for k in set(mapped) if mapped.count(k) > 1]
            if missing or duplicates:
                self.files.setCurrentIndex(i)
                QMessageBox.warning(
                    self,
                    "열 연결 확인",
                    (
                        "연결이 필요합니다  " + ", ".join(missing)
                        if missing
                        else "중복 연결을 해제하세요  " + ", ".join(duplicates)
                    ),
                )
                return
        self.defaults = {
            k: (x.currentData() if k == "region" else x.text().strip())
            for k, x in self.fields.items()
        }
        self.accept()
