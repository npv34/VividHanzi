"""Writes src/features/speech/pronunciation/target.fixtures.json: what Pronunciada's Python gives
for each input in target-inputs.json. target.test.ts holds the TypeScript port to these.

Run (pronunciada 1.3.1, Python 3.12):
    python3.12 -m venv /tmp/pron && /tmp/pron/bin/pip install "pronunciada[zh]==1.3.1"
    /tmp/pron/bin/python scripts/pronunciation/make-target-fixtures.py
"""
import json
from pathlib import Path

from pronunciada.core import phones_from_pinyin

here = Path(__file__).parent
out = []
for item in json.loads((here / "target-inputs.json").read_text(encoding="utf-8")):
    reading, text = item["reading"], item["text"]
    try:
        out.append({"reading": reading, "text": text, "target": phones_from_pinyin(reading, text)})
    except Exception:
        out.append({"reading": reading, "text": text, "error": True})
dest = here.parent.parent / "src/features/speech/pronunciation/target.fixtures.json"
dest.write_text(json.dumps(out, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print(f"{len(out)} fixtures, {sum('error' in o for o in out)} errors -> {dest}")
