import math

from PySide6.QtCore import QPointF, Qt, QTimer, QUrl
from PySide6.QtGui import QBrush, QColor, QPainter, QPainterPath, QPen, QPixmap
from PySide6.QtNetwork import QNetworkAccessManager, QNetworkDiskCache, QNetworkRequest
from PySide6.QtWidgets import (
    QGraphicsEllipseItem,
    QGraphicsItem,
    QGraphicsScene,
    QGraphicsView,
)

from core.database import HOME

WORLD = 256 * 2**18


def project(lat, lon):
    return QPointF(
        WORLD * (lon + 180) / 360,
        WORLD * (1 - math.asinh(math.tan(math.radians(lat))) / math.pi) / 2,
    )


def inverse(p):
    return [
        math.degrees(math.atan(math.sinh(math.pi * (1 - 2 * p.y() / WORLD)))),
        p.x() * 360 / WORLD - 180,
    ]


class Handle(QGraphicsEllipseItem):
    def __init__(self, p, color, r, fn):
        super().__init__(-r, -r, 2 * r, 2 * r)
        self.setPos(p)
        self.fn = fn
        self.setBrush(QBrush(QColor(color)))
        self.setPen(QPen(Qt.white))
        self.setZValue(r)
        self.setFlag(QGraphicsItem.ItemIgnoresTransformations)
        self.setFlag(QGraphicsItem.ItemIsMovable, bool(fn))

    def mouseReleaseEvent(self, e):
        super().mouseReleaseEvent(e)
        if self.fn:
            self.fn(inverse(self.pos()))


class Map(QGraphicsView):
    def __init__(self):
        super().__init__()
        self.setScene(QGraphicsScene(self))
        self.setSceneRect(0, 0, WORLD, WORLD)
        self.setRenderHint(QPainter.Antialiasing)
        self.setDragMode(
            self.ScrollHandDrag
            if hasattr(self, "ScrollHandDrag")
            else QGraphicsView.ScrollHandDrag
        )
        self.setTransformationAnchor(QGraphicsView.AnchorUnderMouse)
        self.net = QNetworkAccessManager(self)
        cache = QNetworkDiskCache(self.net)
        cache.setCacheDirectory(str(HOME / "tiles"))
        self.net.setCache(cache)
        self.tiles = {}
        self.waiting = set()
        self.active = False
        self.timer = QTimer(self)
        self.timer.setSingleShot(True)
        self.timer.timeout.connect(self.renderTiles)
        for bar in [self.verticalScrollBar(), self.horizontalScrollBar()]:
            bar.valueChanged.connect(self.refresh)

    def refresh(self, *a):
        self.timer.start(250)

    def wheelEvent(self, e):
        f = 2 if e.angleDelta().y() > 0 else 0.5
        if 2**-13 <= self.transform().m11() * f <= 4:
            self.scale(f, f)
            self.refresh()

    def renderTiles(self):
        if not self.active or not self.isVisible():
            return
        z = max(6, min(18, round(18 + math.log2(self.transform().m11()))))
        size = WORLD / 2**z
        v = self.mapToScene(self.viewport().rect()).boundingRect()
        needed = {
            (z, x, y)
            for x in range(int(v.left() / size), int(v.right() / size) + 1)
            for y in range(int(v.top() / size), int(v.bottom() / size) + 1)
            if 0 <= x < 2**z and 0 <= y < 2**z
        }
        for k in self.tiles.keys() - needed:
            self.scene().removeItem(self.tiles.pop(k))
        self.needed = needed
        for k in needed - self.tiles.keys() - self.waiting:
            z, x, y = k
            self.waiting.add(k)
            req = QNetworkRequest(
                QUrl(f"https://tile.openstreetmap.org/{z}/{x}/{y}.png")
            )
            req.setRawHeader(
                b"User-Agent",
                b"SUBTYPE-RouteManager/1.0 (+https://github.com/s3h0726/SUBTYPE)",
            )
            req.setAttribute(
                QNetworkRequest.CacheLoadControlAttribute, QNetworkRequest.PreferCache
            )
            reply = self.net.get(req)
            reply.finished.connect(lambda k=k, r=reply: self.tile(k, r))

    def tile(self, k, r):
        self.waiting.discard(k)
        r.deleteLater()
        if k not in self.needed:
            return
        pm = QPixmap()
        if pm.loadFromData(r.readAll()):
            z, x, y = k
            size = WORLD / 2**z
            item = self.scene().addPixmap(pm)
            item.setScale(size / 256)
            item.setPos(x * size, y * size)
            item.setZValue(-10)
            self.tiles[k] = item

    def drawRoutes(self, records, edit=False, fit=True):
        self.scene().clear()
        self.tiles = {}
        self.needed = set()
        self.active = True
        for r, old in records:
            dirs = r["dirs"]
            for i, d in enumerate(dirs):
                color = "#808398" if old else ["#006de0", "#ee4e32"][i % 2]
                shape = d["path"] or (r.get("combined") if i == 0 else []) or []
                line = QPainterPath()
                for j, pt in enumerate(shape):
                    p = project(*pt)
                    if j and math.dist(pt, shape[j - 1]) > 0.022:
                        self.scene().addLine(
                            p.x() - 10, p.y(), p.x() + 10, p.y(), QPen(QColor("red"), 8)
                        )
                        line.moveTo(p)
                    elif j:
                        line.lineTo(p)
                    else:
                        line.moveTo(p)
                    if edit and not old:
                        self.scene().addItem(
                            Handle(
                                p,
                                color,
                                3,
                                lambda xy, s=shape, n=j: s.__setitem__(n, xy),
                            )
                        )
                pen = QPen(QColor(color), 4)
                pen.setCosmetic(True)
                self.scene().addPath(line, pen)
                for n, s in enumerate(d["stops"]):
                    p = project(s["lat"], s["lon"])
                    fn = lambda xy, s=s: s.update(lat=xy[0], lon=xy[1])
                    h = Handle(p, color, 6, fn if edit and not old else None)
                    self.scene().addItem(h)
                    label = f"{d['direction']} · {n + 1} {s['name']}"
                    h.setToolTip(label)
                    if not old:
                        t = self.scene().addSimpleText(label)
                        t.setPos(p)
                        t.setBrush(QColor("#131934"))
                        t.setFlag(QGraphicsItem.ItemIgnoresTransformations)
                        t.setZValue(10)
                        t.setAcceptedMouseButtons(Qt.NoButton)
        if fit and self.scene().items():
            self.fitInView(
                self.scene().itemsBoundingRect().adjusted(-100, -100, 100, 100),
                Qt.KeepAspectRatio,
            )
        self.refresh()
