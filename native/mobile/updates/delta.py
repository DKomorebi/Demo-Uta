"""Generate a streaming BSDiff patch. No signing credentials are used here."""
import bz2, gzip, hashlib, json, struct, sys
from pathlib import Path
import bsdiff4

def unpack(data):
    n = int.from_bytes(data, "little")
    return -(n & ((1<<63)-1)) if n>>63 else n

def generate(base, target, dest):
    raw = bsdiff4.diff(base, target)
    assert raw[:8] == b"BSDIFF40"
    a, b, size = (unpack(raw[i:i+8]) for i in (8,16,24))
    assert size == len(target)
    ctrl, diff, extra = (bz2.decompress(x) for x in
        (raw[32:32+a], raw[32+a:32+a+b], raw[32+a+b:]))
    x = y = 0
    with gzip.open(dest, "wb", compresslevel=6) as stream:
        stream.write(struct.pack(">4sQ", b"DUT1", size))
        for i in range(0, len(ctrl), 24):
            d, e, z = (unpack(ctrl[j:j+8]) for j in (i,i+8,i+16))
            stream.write(struct.pack(">iii",d,e,z))
            stream.write(diff[x:x+d])
            stream.write(extra[y:y+e])
            x += d
            y += e
    assert x+y == size

def meta(path):
    return dict(size=path.stat().st_size,sha256=hashlib.sha256(path.read_bytes()).hexdigest())

def prepare(folder, version, previous, notes):
    apk = folder / f"{version}.apk"
    data = dict(versionCode=version, notes=notes, apk=meta(apk))
    if previous:
        assert 0 < previous < version
        base = folder / f"{previous}.apk"
        patch = folder / f"{previous}-{version}.dut"
        generate(base.read_bytes(),apk.read_bytes(),patch)
        if patch.stat().st_size < apk.stat().st_size:
            data["patch"] = {**meta(patch),"from":previous,"baseSha256":meta(base)["sha256"]}
    (folder/"latest.json").write_text(json.dumps(data,ensure_ascii=False),encoding="utf-8")
    print(data)
    return data

if __name__=="__main__":
    prepare(Path(sys.argv[1]),int(sys.argv[2]),int(sys.argv[3]),sys.argv[4])
