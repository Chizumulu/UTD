"""Read-only location evidence for an unfamiliar public lineup graphic.

No roster lookup, lineup inference, or approval is performed here.
Coordinates are reported in the existing 691 x 861 reference grid.
"""
import csv
import io
import json
import subprocess
import sys
from collections import defaultdict
from PIL import Image, ImageOps

with Image.open(sys.stdin.buffer) as original:
    if original.width * original.height > 25_000_000:
        raise ValueError("Lineup image too large")
    image = ImageOps.exif_transpose(original).convert("L")
    ref = image.resize((691, 861), Image.Resampling.LANCZOS)
    region = (20, 100, 671, 815)
    gray = ImageOps.autocontrast(ref.crop(region))
    gray = gray.resize((gray.width * 3, gray.height * 3), Image.Resampling.LANCZOS)
    observations = []
    for label, variant in [("gray", gray), ("invert", ImageOps.invert(gray)),
                           ("threshold", ImageOps.invert(gray.point(lambda p: 255 if p > 150 else 0)))]:
        payload = io.BytesIO()
        variant.save(payload, format="PNG")
        raw = subprocess.run(
            ["tesseract", "stdin", "stdout", "-l", "kor+eng", "--psm", "11", "tsv"],
            input=payload.getvalue(), capture_output=True, check=True, timeout=30
        ).stdout.decode("utf-8", errors="replace")
        words = []
        for row in csv.DictReader(io.StringIO(raw), delimiter="\t"):
            value = (row.get("text") or "").strip()
            if row.get("level") != "5" or not value:
                continue
            try:
                x = round(int(row["left"]) / 3 + region[0])
                y = round(int(row["top"]) / 3 + region[1])
                w = round(int(row["width"]) / 3)
                h = round(int(row["height"]) / 3)
                confidence = round(float(row["conf"]), 1)
            except (ValueError, TypeError, KeyError):
                continue
            words.append({"text":value,"box":[x,y,x+w,y+h],"confidence":confidence,
                          "line":[row["block_num"],row["par_num"],row["line_num"]]})
        observations.append({"pass":label,"words":words})
    print(json.dumps({"imageSize":[image.width,image.height],"referenceSize":[691,861],
                      "region":region,"observations":observations},ensure_ascii=False))
