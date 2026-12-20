
import json
import gzip
import base64
from pathlib import Path

BASE = Path(__file__).resolve().parent

source = BASE / "decoded_route.json"

with source.open(encoding="utf-8-sig") as f:
    payload = json.load(f)

route_id = payload["route"]["id"]

raw = json.dumps(
    payload,
    ensure_ascii=False,
    separators=(",", ":")
).encode("utf-8")

compressed = gzip.compress(raw)

encoded = base64.b64encode(compressed).decode("ascii")

result = {
    "encoding": "subtype-route-gzip-v1",
    "routeId": route_id,
    "data": encoded
}

output = BASE / "output"
output.mkdir(exist_ok=True)

target = output / f"{route_id}.json"

target.write_text(
    json.dumps(result, ensure_ascii=False),
    encoding="utf-8"
)

print(f"Encoding complete: {target}")
