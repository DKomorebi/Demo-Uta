"""One-time nginx setup. Revert config in memory if validation or reload fails."""
from pathlib import Path
import subprocess
site = Path("/etc/nginx/conf.d/uta.anistart.cn.conf")
snippet = Path("/opt/demo-uta/updates/private.conf")
original = site.read_text()
prior = snippet.read_bytes() if snippet.exists() else None
anchor = "    location ~ ^/api/auth/(register|login)$ {"
line = f"    include {snippet};"
if original.count(anchor)!=1:
    raise SystemExit("Unexpected site config")
try:
    snippet.write_bytes(Path(__file__).with_name("private.conf").read_bytes())
    if line not in original:
        site.write_text(original.replace(anchor,line+chr(10)+anchor))
    subprocess.run(["nginx","-t"],check=True)
    subprocess.run(["systemctl","reload","nginx"],check=True)
except Exception:
    site.write_text(original)
    if prior is not None:
        snippet.write_bytes(prior)
    raise
