import time

import requests

from core.database import now


class Problem(Exception):
    pass


def fetch(url, post=None, params=None, raw=False):
    for n in range(4):
        time.sleep(0.65 * 2**n)
        try:
            r = requests.request(
                "POST" if post else "GET",
                url,
                data=post,
                params=params,
                headers={
                    "User-Agent": "SUBTYPE-RouteManager/1.0 (+https://github.com/s3h0726/SUBTYPE)"
                },
                timeout=(8, 30),
                allow_redirects=False,
            )
            if r.status_code == 429:
                raise Problem("호출 한도 도달 · 나중에 재시도")
            r.raise_for_status()
            return r.content if raw else r.json()
        except (ValueError, requests.RequestException):
            pass
    raise Problem("서버 응답 또는 형식 오류")


def stop(uid, name, lat, lon, length=0):
    return dict(
        id=str(uid or ""), name=name, lat=float(lat), lon=float(lon), length=length
    )


def finish(r, url, license, dirs, **fields):
    if not dirs or not any(d["stops"] for d in dirs):
        raise Problem("정류장 응답 없음")
    return dict(r, dirs=dirs, url=url, license=license, time=now(), **fields)
