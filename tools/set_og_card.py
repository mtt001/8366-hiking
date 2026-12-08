#!/usr/bin/env python3
"""Set the LINE / social link-preview card for the next outing.

Run before each outing announcement:

    python3 tools/set_og_card.py --date 1209 \
        --title "8366 Go Hiking!  12/9(三) 9:00紅樹林站#2出口" \
        --desc "淡江大橋, 八里水岸, 船渡淡水" \
        --icon docs/plans/1209-icon.svg --map docs/plans/estuary.jpg

What it does:
  1. With --icon and --map, builds docs/plans/og-<date>.png (1200x630): the
     icon on the left, the route map on the right. Rendered with macOS `sips`
     (no image libraries needed). Without them, it uses an existing
     docs/plans/og-<date>.png.
  2. Points the og:* tags in docs/index.html at that image and text.
  3. Writes docs/preview/<date>.html, a small page with the same card that
     forwards to the homepage. Share that link (add ?v=N if LINE shows an old
     card: LINE caches previews per URL).
"""
import argparse
import base64
import html
import re
import subprocess
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SITE = "https://mtt001.github.io/8366-hiking/"
W, H = 1200, 630


def compose(icon: Path, mapimg: Path, out: Path) -> None:
    svg = icon.read_text(encoding="utf-8").strip()
    m = re.match(r"<svg[^>]*?viewBox=\"([^\"]+)\"[^>]*>", svg)
    viewbox = m.group(1) if m else "0 0 180 164"
    inner = re.sub(r"^<svg[^>]*>", "", svg)
    inner = re.sub(r"</svg>\s*$", "", inner)
    inner = re.sub(r"<title>.*?</title>", "", inner, flags=re.S)
    # freeze animations so the still frame is the resting pose
    inner = inner.replace("</style>", "*{animation:none!important}</style>")
    mime = "image/png" if mapimg.suffix.lower() == ".png" else "image/jpeg"
    data = base64.b64encode(mapimg.read_bytes()).decode()
    card = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect width="{W}" height="{H}" fill="#1e2b27"/>
<svg x="30" y="85" width="480" height="460" viewBox="{viewbox}">{inner}</svg>
<defs><clipPath id="r"><rect x="520" y="125" width="650" height="379" rx="22"/></clipPath></defs>
<image x="520" y="125" width="650" height="379" preserveAspectRatio="xMidYMid slice" clip-path="url(#r)" xlink:href="data:{mime};base64,{data}"/>
</svg>'''
    with tempfile.TemporaryDirectory() as tmp:
        src = Path(tmp) / "card.svg"
        src.write_text(card, encoding="utf-8")
        subprocess.run(["sips", "-s", "format", "png", str(src), "--out", str(out)],
                       check=True, capture_output=True)


def set_meta(page: str, prop: str, value: str) -> str:
    tag = f'<meta property="{prop}" content="{html.escape(value, quote=True)}">'
    pat = re.compile(rf'<meta property="{re.escape(prop)}" content="[^"]*">')
    if pat.search(page):
        return pat.sub(lambda _: tag, page, count=1)
    return page.replace('<meta property="og:type"', tag + '<meta property="og:type"', 1)


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--date", required=True, help="MMDD of the outing, e.g. 1209")
    ap.add_argument("--title", required=True)
    ap.add_argument("--desc", required=True)
    ap.add_argument("--icon", type=Path)
    ap.add_argument("--map", type=Path)
    a = ap.parse_args()

    img = DOCS / "plans" / f"og-{a.date}.png"
    if a.icon and a.map:
        compose(a.icon, a.map, img)
    if not img.exists():
        sys.exit(f"missing {img}; pass --icon and --map to build it")
    img_url = f"{SITE}plans/{img.name}"

    index = DOCS / "index.html"
    page = index.read_text(encoding="utf-8")
    for prop, val in (("og:image", img_url), ("og:image:width", str(W)), ("og:image:height", str(H)),
                      ("og:title", a.title), ("og:description", a.desc)):
        page = set_meta(page, prop, val)
    index.write_text(page, encoding="utf-8")

    t, d = html.escape(a.title, quote=True), html.escape(a.desc, quote=True)
    preview = DOCS / "preview" / f"{a.date}.html"
    preview.parent.mkdir(exist_ok=True)
    preview.write_text(f'''<!doctype html>
<html lang="zh-Hant">
<head>
<meta charset="utf-8">
<title>{t}</title>
<meta property="og:type" content="website">
<meta property="og:locale" content="zh_TW">
<meta property="og:title" content="{t}">
<meta property="og:description" content="{d}">
<meta property="og:image" content="{img_url}">
<meta property="og:image:width" content="{W}">
<meta property="og:image:height" content="{H}">
<meta property="og:url" content="{SITE}preview/{a.date}.html">
<meta http-equiv="refresh" content="0; url=../">
</head>
<body><a href="../">8366 Go Hiking!</a></body>
</html>
''', encoding="utf-8")
    print(f"card set: {img.relative_to(ROOT)}, docs/index.html, {preview.relative_to(ROOT)}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
