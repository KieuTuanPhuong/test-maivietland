"""Summarize a `bombadil trace --json` file: violations grouped by property and evidence."""
import collections
import json
import re
import sys

ORIGIN = "https://appsale-production.up.railway.app"
# Which snapshot cell holds the evidence for each property.
EVIDENCE = {
    "noConsoleErrors": "consoleErrors",
    "noUncaughtExceptions": "uncaughtExceptions",
    "noUnhandledPromiseRejections": "unhandledPromiseRejections",
    "noHttpErrorCodes": "responseStatus",
    "noBrokenImages": "brokenImages",
    "noLeakedValues": "leakedValues",
    "noHorizontalOverflow": "overflowPx",
    "hasTitle": "title",
}


def normalize(value):
    text = value.get("message") or value.get("text") or json.dumps(value, ensure_ascii=False) if isinstance(value, dict) else str(value)
    text = re.sub(r"\d+ seconds?", "N seconds", text)
    return re.sub(r"\s+", " ", text)[:260]


def find_evidence(violation, wanted):
    """Collect snapshot values named in the violation tree."""
    found = []
    if isinstance(violation, dict):
        if "name" in violation and "value" in violation and "index" in violation:
            if wanted is None or violation["name"] == wanted:
                found.append(violation["value"])
        for child in violation.values():
            found += find_evidence(child, wanted)
    elif isinstance(violation, list):
        for child in violation:
            found += find_evidence(child, wanted)
    return found


rows = [json.loads(line) for line in open(sys.argv[1], encoding="utf-8")]
t0 = rows[0]["metadata"]["timestamp"]
groups = collections.Counter()
first = {}
urls_for = collections.defaultdict(collections.Counter)
for row in rows:
    meta = row["metadata"]
    url = meta["state"]["url"].replace(ORIGIN, "") or "/"
    for violation in meta["violations"] or []:
        name = violation["name"]
        values = find_evidence(violation["violation"], None)
        items = []
        for value in values:
            items += value if isinstance(value, list) else [value]
        for item in items or ["?"]:
            key = (name, normalize(item))
            groups[key] += 1
            urls_for[key][url] += 1
            first.setdefault(key, (row["index"], round((meta["timestamp"] - t0) / 1e6, 1)))

actions = collections.Counter(
    next(iter(a)) if isinstance(a, dict) else str(a) for a in (r["metadata"]["action"] for r in rows)
)
urls = collections.Counter(r["metadata"]["state"]["url"].replace(ORIGIN, "") or "/" for r in rows)
print("states", len(rows), "duration_s", round((rows[-1]["metadata"]["timestamp"] - t0) / 1e6))
print("actions", dict(actions))
print("urls", len(urls))
for url, count in urls.most_common(40):
    print("  ", count, url[:150])
print("violation groups", len(groups))
for key, count in groups.most_common(60):
    print(count, key[0], "|", key[1])
    print("    first state/time:", first[key], "urls:", dict(urls_for[key].most_common(4)))
