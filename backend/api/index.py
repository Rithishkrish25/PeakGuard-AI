"""Vercel Python serverless entrypoint for the PeakGuard AI API.

Exposes the FastAPI app from app.main; vercel.json rewrites all routes
here. The backend directory is the Vercel project root, so app/, data/
and models/ sit alongside this file's parent directory.

Asset note: when deployed via inline file upload, the 5.5 MB dataset
CSV and 874 KB model booster cannot ride in a single upload call, so
they ship gzip-compressed in 60 KB parts under assets/ and are
reassembled byte-for-byte into /tmp on cold start (PEAKGUARD_ASSET_DIR
points the service there). When the real files are present (local,
Docker, git deployment) this bootstrap is a no-op.
"""
import gzip
import os
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT))


def _ensure_assets() -> None:
    csv_path = ROOT / "data" / "synthetic_factory_load.csv"
    model_path = ROOT / "models" / "model.txt"
    base = Path("/tmp/peakguard-assets")
    # libgomp.so.1 (from the scikit-learn 1.10 wheel, SONAME patched
    # from libgomp-<hash>.so.1.0.0 to libgomp.so.1 so preloading it
    # satisfies LightGBM's dependency) is always reassembled when
    # shipped: LightGBM needs it and the Vercel Python runtime does
    # not provide it.
    targets = [("libgomp.so.1.gz", base / "libgomp.so.1")]
    if not (csv_path.exists() and model_path.exists()):
        targets += [("data.csv.gz", base / "data" / csv_path.name),
                    ("model.txt.gz", base / "models" / model_path.name)]
    for name, dest in targets:
        if dest.exists() and dest.stat().st_size > 0:
            continue
        parts = sorted((ROOT / "assets").glob(name + ".part*"))
        if not parts:
            if name == "libgomp.so.1.gz":
                continue  # local/Docker: system libgomp is used
            raise RuntimeError(f"missing asset parts for {name}")
        blob = b"".join(p.read_bytes() for p in parts)
        dest.parent.mkdir(parents=True, exist_ok=True)
        dest.write_bytes(gzip.decompress(blob))
    if (base / "libgomp.so.1").exists():
        os.environ.setdefault("PEAKGUARD_LIBGOMP",
                              str(base / "libgomp.so.1"))
    if not (csv_path.exists() and model_path.exists()):
        os.environ.setdefault("PEAKGUARD_ASSET_DIR", str(base))


_ensure_assets()

from app.main import app  # noqa: E402,F401
