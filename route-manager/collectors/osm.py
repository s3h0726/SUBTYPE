from .net import Problem, fetch


def supplement(r, index, relation):
    d = r["dirs"][index]
    if d["path"] or r.get("combined"):
        raise Problem("기존 경로 보호 중")
    if any(x in (r.get("kind") or "") for x in ["똑버스", "수요응답", "DRT"]):
        raise Problem("고정 경로 확인 필요")
    if relation:
        url = (
            "https://api.openstreetmap.org/api/0.6/relation/"
            + str(int(relation))
            + "/full.json"
        )
        data = fetch(url)["elements"]
        objects = {(x["type"], x["id"]): x for x in data}
        rel = objects["relation", int(relation)]
        if rel["tags"].get("route") != "bus" or rel["tags"].get("ref") != r["no"]:
            raise Problem("버스 번호 불일치")
        ways = [
            objects["way", x["ref"]]
            for x in rel["members"]
            if x["type"] == "way" and x["role"] in ("", "forward", "backward")
        ]
        chain = []
        for i, w in enumerate(ways):
            nodes = w["nodes"]
            if (chain and chain[-1] == nodes[-1]) or (
                not chain and len(ways) > 1 and nodes[0] in ways[1]["nodes"]
            ):
                nodes = nodes[::-1]
            if chain and chain[-1] != nodes[0]:
                raise Problem("OSM 경로 단절")
            chain.extend(nodes)
        path = [[objects["node", n]["lat"], objects["node", n]["lon"]] for n in chain]
    else:
        url = "http://127.0.0.1:5000/route/v1/driving/"
        pts = ";".join(str(s["lon"]) + "," + str(s["lat"]) for s in d["stops"])
        data = fetch(
            url + pts,
            params=dict(
                overview="full", geometries="geojson", continue_straight="true"
            ),
        )
        path = [p[::-1] for p in data["routes"][0]["geometry"]["coordinates"]]
    d.update(path=path, extra=url)
    r.update(estimate=True, approved=False)
