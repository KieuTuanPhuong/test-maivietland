"""Build player.html next to this file from run1.jsonl (bombadil trace --json)."""
import json
import pathlib
import sys

here = pathlib.Path(__file__).parent
origin = "https://appsale-production.up.railway.app"
name = sys.argv[1] if len(sys.argv) > 1 else "run1"
frames = "frames" if name == "run1" else name + "-frames"
rows = [json.loads(line) for line in open(here / (name + ".jsonl"), encoding="utf-8")]
t0 = rows[0]["metadata"]["timestamp"]


def describe(action):
    if not action:
        return "start"
    if not isinstance(action, dict):
        return str(action)
    kind, body = next(iter(action.items()))
    text = ((body or {}).get("fingerprint") or {}).get("text_content") if isinstance(body, dict) else None
    return f"{kind}: {text[:40]}" if text else kind


meta = []
for row in rows:
    m = row["metadata"]
    errors = [v["name"] for v in m["violations"] or []]
    meta.append({
        "t": round((m["timestamp"] - t0) / 1e6, 1),
        "a": describe(m["action"]),
        "u": m["state"]["url"].replace(origin, "") or "/",
        "v": errors,
    })

template = (here / "player.template.html").read_text(encoding="utf-8")
(here / ("player.html" if name == "run1" else name + "-player.html")).write_text(
    template.replace("frames/", frames + "/").replace("__META__", json.dumps(meta, ensure_ascii=False)), encoding="utf-8"
)
print("frames", len(meta), "violating", sum(1 for m in meta if m["v"]))
