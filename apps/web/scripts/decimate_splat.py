#!/usr/bin/env python3
"""
Decimate a binary-little-endian Gaussian-splat PLY by keeping the most
visually significant splats.

Significance = sigmoid(opacity) * (area of the two largest axes), which
retains large, opaque splats that carry most of the rendered image and
discards small faint ones. Naive random subsampling is avoided: because
each splat contributes alpha, uniform dropping thins the whole scene and
produces a washed-out result.

Usage: decimate_splat.py IN.ply OUT.ply --keep 150000
"""
import argparse, sys
import numpy as np


def read_header(f):
    header, line = b"", b""
    while True:
        line = f.readline()
        header += line
        if line.strip() == b"end_header":
            break
        if len(header) > 100_000:
            sys.exit("no end_header found in first 100 KB")
    text = header.decode("ascii", "replace")
    if "binary_little_endian" not in text:
        sys.exit("only binary_little_endian PLY is supported")
    count, props = None, []
    for l in text.splitlines():
        p = l.split()
        if len(p) >= 3 and p[0] == "element" and p[1] == "vertex":
            count = int(p[2])
        elif len(p) == 3 and p[0] == "property":
            props.append((p[1], p[2]))
    if count is None:
        sys.exit("no 'element vertex' in header")
    return header, count, props


NP = {"float": "<f4", "float32": "<f4", "double": "<f8", "uchar": "u1",
      "uint8": "u1", "char": "i1", "int": "<i4", "uint": "<u4",
      "short": "<i2", "ushort": "<u2"}


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("src"); ap.add_argument("dst")
    ap.add_argument("--keep", type=int, required=True)
    a = ap.parse_args()

    with open(a.src, "rb") as f:
        header, count, props = read_header(f)
        dtype = np.dtype([(n, NP[t]) for t, n in props])
        data = np.fromfile(f, dtype=dtype, count=count)

    if len(data) != count:
        sys.exit(f"expected {count} splats, read {len(data)}")
    print(f"in : {count:,} splats  ({dtype.itemsize} B each)")

    if a.keep >= count:
        sys.exit("--keep is not smaller than the input; nothing to do")

    names = {n for _, n in props}
    if {"opacity", "scale_0", "scale_1", "scale_2"} <= names:
        alpha = 1.0 / (1.0 + np.exp(-data["opacity"].astype(np.float64)))
        s = np.stack([np.exp(data[f"scale_{i}"].astype(np.float64)) for i in range(3)], 1)
        s.sort(axis=1)
        score = alpha * s[:, 1] * s[:, 2]      # two largest axes ~ screen area
        method = "opacity x area"
    else:
        rng = np.random.default_rng(0)
        score = rng.random(count)
        method = "random (no opacity/scale fields)"

    idx = np.argpartition(score, count - a.keep)[count - a.keep:]
    idx.sort()                                  # preserve original ordering
    kept = data[idx]

    new_header = b""
    for line in header.split(b"\n"):
        if line.startswith(b"element vertex"):
            new_header += b"element vertex %d\n" % a.keep
        elif line.strip() == b"end_header":
            new_header += b"end_header\n"
            break
        elif line:
            new_header += line + b"\n"

    with open(a.dst, "wb") as f:
        f.write(new_header)
        kept.tofile(f)

    import os
    print(f"out: {a.keep:,} splats  ({method})")
    print(f"     {os.path.getsize(a.src)/1048576:.1f} MB -> {os.path.getsize(a.dst)/1048576:.1f} MB")


if __name__ == "__main__":
    main()
