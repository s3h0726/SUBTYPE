
import json
import gzip
import base64
from pathlib import Path

raw = input("파일 경로 또는 JSON 입력: ").strip()

try:
    if raw.startswith("{"):
        route = json.loads(raw)
    else:
        path = Path(raw.strip('"'))

        with path.open(encoding="utf-8-sig") as f:
            route = json.load(f)

    decoded = base64.b64decode(route["data"])
    decompressed = gzip.decompress(decoded)
    result = json.loads(decompressed)

    output = Path("decoded_route.json")

    output.write_text(
        json.dumps(
            result,
            ensure_ascii=False,
            indent=2
        ),
        encoding="utf-8"
    )

    print("압축 해제 성공!")
    print("저장 위치:", output.resolve())

except Exception as e:
    print("오류:", e)
