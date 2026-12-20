
import os
import json
import time
import requests

from pathlib import Path
from dotenv import load_dotenv

load_dotenv()

KEY = os.getenv("TAGO_API_KEY")

BASE = (
    "https://apis.data.go.kr/1613000/"
    "BusRouteInfoInqireService"
)

OUT = Path("output")
OUT.mkdir(exist_ok=True)

session = requests.Session()


def api(endpoint, **params):
    max_retries = 5

    for attempt in range(max_retries):
        try:
            time.sleep(0.5)

            r = session.get(
                f"{BASE}/{endpoint}",
                params={
                    "serviceKey": KEY,
                    "_type": "json",
                    **params
                },
                timeout=60
            )

            r.raise_for_status()

            data = r.json()["response"]
            header = data["header"]
            code = str(header["resultCode"])

            if code in ("00", "0"):
                return data.get("body", {})

            if code != "99":
                raise ValueError(header)

            print("TAGO 서버 오류: 99")

        except (requests.RequestException,
                KeyError, RuntimeError):
            print("API 연결 오류")

        if attempt < max_retries - 1:
            wait = 5 * (2 ** attempt)

            print(
                f"{wait}초 후 재시도 "
                f"({attempt + 1}/{max_retries})"
            )

            time.sleep(wait)

    raise RuntimeError("API 재시도 한도 초과")



def extract_items(body):
    items = body.get("items") or {}

    if not isinstance(items, dict):
        return []

    items = items.get("item", [])

    if isinstance(items, dict):
        return [items]

    return items or []


def fetch_all(endpoint, **params):
    result = []
    page = 1

    while True:
        body = api(
            endpoint,
            pageNo=page,
            numOfRows=100,
            **params
        )

        items = extract_items(body)

        if not items:
            break

        result.extend(items)

        total = int(
            body.get("totalCount", len(result))
        )

        if len(result) >= total:
            break

        page += 1

    return result


def get_cities():
    return extract_items(api("getCtyCodeList"))


def get_routes(city_code):
    return fetch_all(
        "getRouteNoList",
        cityCode=city_code
    )


def get_stops(city_code, route_id):
    return fetch_all(
        "getRouteAcctoThrghSttnList",
        cityCode=city_code,
        routeId=route_id
    )


def generate_route(city, route, stops):
    stops = sorted(
        stops,
        key=lambda x: int(x["nodeord"])
    )

    stations = []

    for stop in stops:
        stations.append({
            "id": str(stop["nodeid"]),
            "name": stop.get("nodenm"),
            "order": int(stop["nodeord"]),
            "lat": float(stop["gpslati"]),
            "lon": float(stop["gpslong"]),
            "direction": stop.get("updowncd")
        })

    return {
        "id": (
            f"KR_{city['citycode']}_"
            f"{route['routeid']}"
        ),
        "source": "TAGO",
        "country": "KR",
        "city": city["cityname"],
        "cityCode": city["citycode"],
        "routeId": route["routeid"],
        "name": str(route["routeno"]),
        "type": "bus",
        "busType": route.get("routetp"),
        "start": route.get("startnodenm"),
        "end": route.get("endnodenm"),
        "stations": stations,
        "geometryType": "stop_points",
        "coordinates": [
            [s["lon"], s["lat"]]
            for s in stations
        ]
    }


def save_json(path, data):
    temp = path.with_suffix(".tmp")

    temp.write_text(
        json.dumps(
            data,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    temp.replace(path)


def collect_city(city):
    code = city["citycode"]
    name = city["cityname"]

    folder = OUT / str(code)
    folder.mkdir(exist_ok=True)

    routes = get_routes(code)

    print(f"\n{name}: {len(routes)}개 노선")

    for index, route in enumerate(routes, 1):
        route_id = route["routeid"]
        path = folder / f"{route_id}.json"

        if path.exists():
            continue

        try:
            stops = get_stops(code, route_id)

            if not stops:
                raise ValueError("정류장 정보 없음")

            data = generate_route(
                city, route, stops
            )

            save_json(path, data)

            print(
                f"[{index}/{len(routes)}] "
                f"{data['name']}번 저장 완료"
            )

        except Exception as e:
            print(f"수집 실패: {route_id}")

            with open(
                "errors.log",
                "a",
                encoding="utf-8"
            ) as f:
                f.write(
                    f"{code} {route_id} "
                    f"{type(e).__name__}\n"
                )


def main():
    if not KEY:
        raise RuntimeError(
            ".env에 API 키를 입력하세요."
        )

    cities = get_cities()

    for city in cities:
        print(
            city["citycode"],
            city["cityname"]
        )

    target = input(
        "\n도시 코드 또는 ALL: "
    ).strip()

    for city in cities:
        if (
            target.upper() == "ALL"
            or str(city["citycode"]) == target
        ):
            try:
                collect_city(city)
            except Exception as e:
                print(
                    f"[수집 실패] {city['cityname']}: "
                    f"{type(e).__name__}"
                )
                continue

    print("수집 작업 종료")


if __name__ == "__main__":
    main()