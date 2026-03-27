import urllib.request, json

AV  = "3c58b2ca-5ff0-477a-87c0-bbe8a2c8c771"
KEY = "ak_localtest_3661205d362bb3193dd1b2f02fb1edaf"
BASE = "http://localhost:3000"

def api(method, path, body=None):
    req = urllib.request.Request(
        f"{BASE}{path}", method=method,
        headers={"Authorization": f"Bearer {KEY}", "Content-Type": "application/json"},
        data=json.dumps(body).encode() if body else None
    )
    try:
        with urllib.request.urlopen(req) as r:
            return r.status, (json.loads(r.read()) if r.status != 204 else {})
    except urllib.error.HTTPError as e:
        body_bytes = e.read()
        return e.code, json.loads(body_bytes) if body_bytes else {}

# ── List current bits ──────────────────────────────────────────────────────
status, data = api("GET", f"/api/avatars/{AV}/bits")
bits = data.get("bits", [])
print(f"Found {len(bits)} bits to delete")

for b in bits:
    s, resp = api("DELETE", f"/api/avatars/{AV}/bits/{b['instanceId']}")
    print(f"  DELETE {b['instanceId'][:8]}... {b['boneAttachment']!r:20} → {s}")

# ── Confirm empty ──────────────────────────────────────────────────────────
_, after = api("GET", f"/api/avatars/{AV}/bits")
remaining = len(after.get("bits", []))
print(f"\nAfter cleanup: {remaining} bits" + (" ✓" if remaining == 0 else " ← STILL HAS BITS"))
