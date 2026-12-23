"""Server-side finalization: check immutable artifacts, switch manifest last."""
from pathlib import Path
import fcntl, hashlib, json, os, shutil
root = Path("/opt/demo-uta/updates")
stage = Path(__file__).resolve().parent
lock = (root / ".publish.lock").open("a")
fcntl.flock(lock, fcntl.LOCK_EX)
latest = root / "latest.json"
manifest = stage / "latest.json"
data = json.loads(manifest.read_text())
v = int(data["versionCode"])
if not 0 < v <= 2100000000 or (latest.exists() and v <= json.loads(latest.read_text())["versionCode"]):
    raise SystemExit("Release version must increase")
def verify(path, meta):
    if path.stat().st_size != meta["size"] or hashlib.sha256(path.read_bytes()).hexdigest() != meta["sha256"]:
        raise SystemExit("Artifact mismatch: " + path.name)
files = {f"{v}.apk":data["apk"]}
if "patch" in data:
    delta = data["patch"]
    old = int(delta["from"])
    if latest.exists():
        prev = json.loads(latest.read_text())
        if old != prev["versionCode"] or delta["baseSha256"] != prev["apk"]["sha256"]:
            raise SystemExit("Patch does not match current release")
    files[f"{old}-{v}.dut"] = delta
for filename,meta in files.items():
    verify(stage / filename,meta)
for filename in [*files,"latest.json"]:
    src=stage/filename
    shutil.chown(src,group="www-data")
    src.chmod(0o640)
    os.replace(src,root/filename)
print("Published",v)
