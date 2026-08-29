#!/usr/bin/env python3
"""Structural check on a binary-little-endian Gaussian-splat PLY."""
import sys, os
import numpy as np

path = sys.argv[1]
f = open(path, "rb")
hdr = b""
while True:
    line = f.readline()
    hdr += line
    if line.strip() == b"end_header":
        break
lines = hdr.decode().splitlines()
props = [ln.split()[1:3] for ln in lines if ln.startswith("property")]
dt = np.dtype([(n, {"float": "<f4", "uchar": "u1"}[t]) for t, n in props])
data = np.fromfile(f, dtype=dt)
declared = int([ln.split()[2] for ln in lines if ln.startswith("element vertex")][0])

assert declared == len(data), f"header says {declared}, read {len(data)}"
assert os.path.getsize(path) == len(hdr) + len(data) * dt.itemsize, "file size mismatch"
xyz = np.stack([data["x"], data["y"], data["z"]], 1)
assert np.isfinite(xyz).all(), "non-finite coordinates present"
print(f"OK  {len(data):,} splats  "
      f"x[{data['x'].min():.2f},{data['x'].max():.2f}] "
      f"y[{data['y'].min():.2f},{data['y'].max():.2f}] "
      f"z[{data['z'].min():.2f},{data['z'].max():.2f}]")
