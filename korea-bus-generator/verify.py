
import json
import gzip
import base64
from pathlib import Path

base = Path(__file__).resolve().parent

original = json.loads(
    (base / "decoded_route.json").read_text(
        encoding="utf-8-sig"
    )
)

route_id = original["route"]["id"]

path = base / "output" / f"{route_id}.json"

encoded = json.loads(path.read_text(encoding="utf-8"))

decoded = json.loads(
    gzip.decompress(
        base64.b64decode(encoded["data"])
    )
)

assert original == decoded, "Data mismatch"

print("PASS: Original and decoded data are identical.")
