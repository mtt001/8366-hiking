#!/usr/bin/env python3
"""Set the LINE / social link-preview card for the next outing.

Automatic mode (see tools/README-og-card.md):

    python3 tools/set_og_card.py --auto [--today YYYY-MM-DD]

Manual mode, run before each outing announcement:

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
import hashlib
import json
import re
import subprocess
import sys
import tempfile
from datetime import datetime, timedelta, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
DOCS = ROOT / "docs"
SITE = "https://mtt001.github.io/8366-hiking/"
W, H = 1200, 630


def compose(icon: Path, mapimg: "Path | None", out: Path) -> None:
    svg = icon.read_text(encoding="utf-8").strip()
    m = re.match(r"<svg[^>]*?viewBox=\"([^\"]+)\"[^>]*>", svg)
    viewbox = m.group(1) if m else "0 0 180 164"
    inner = re.sub(r"^<svg[^>]*>", "", svg)
    inner = re.sub(r"</svg>\s*$", "", inner)
    inner = re.sub(r"<title>.*?</title>", "", inner, flags=re.S)
    # freeze animations so the still frame is the resting pose
    inner = inner.replace("</style>", "*{animation:none!important}</style>")
    if mapimg is None:
        mapxml = ""
        icon_xml = f'<svg x="300" y="45" width="600" height="540" viewBox="{viewbox}">{inner}</svg>'
    else:
        mime = "image/png" if mapimg.suffix.lower() == ".png" else "image/jpeg"
        raw = mapimg.read_bytes()
        # Tall plan posters: the map sits just under the title band, so crop
        # that strip instead of the middle (which is the timetable).
        dims = subprocess.run(["sips", "-g", "pixelWidth", "-g", "pixelHeight", str(mapimg)],
                              capture_output=True, text=True).stdout
        nums = [int(n) for n in re.findall(r"pixel(?:Width|Height): (\d+)", dims)]
        if len(nums) == 2 and nums[1] > nums[0]:
            pw, ph = nums
            ch = round(pw * 379 / 650)
            oy = min(round(ph * 0.195), ph - ch)
            with tempfile.TemporaryDirectory() as tmp:
                cut = Path(tmp) / f"map{mapimg.suffix}"
                cut.write_bytes(raw)
                r = subprocess.run(["sips", "-c", str(ch), str(pw), "--cropOffset", str(oy), "0", str(cut)],
                                   capture_output=True)
                if r.returncode == 0:
                    raw = cut.read_bytes()
        data = base64.b64encode(raw).decode()
        mapxml = (f'<defs><clipPath id="r"><rect x="520" y="125" width="650" height="379" rx="22"/></clipPath></defs>'
                  f'<image x="520" y="125" width="650" height="379" preserveAspectRatio="xMidYMid slice" '
                  f'clip-path="url(#r)" xlink:href="data:{mime};base64,{data}"/>')
        icon_xml = f'<svg x="30" y="85" width="480" height="460" viewBox="{viewbox}">{inner}</svg>'
    card = f'''<svg xmlns="http://www.w3.org/2000/svg" xmlns:xlink="http://www.w3.org/1999/xlink" width="{W}" height="{H}" viewBox="0 0 {W} {H}">
<rect width="{W}" height="{H}" fill="#1e2b27"/>
{icon_xml}
{mapxml}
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


def write_if_changed(path: Path, text: str) -> bool:
    if path.exists() and path.read_text(encoding="utf-8") == text:
        return False
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8")
    return True


def apply_card(mmdd: str, title: str, desc: str) -> list:
    """Point index.html and docs/preview/<mmdd>.html at the card. Returns changed files."""
    img = DOCS / "plans" / f"og-{mmdd}.png"
    version = hashlib.sha1(img.read_bytes()).hexdigest()[:8]
    img_url = f"{SITE}plans/{img.name}?v={version}"
    changed = []

    index = DOCS / "index.html"
    page = index.read_text(encoding="utf-8")
    for prop, val in (("og:image", img_url), ("og:image:width", str(W)), ("og:image:height", str(H)),
                      ("og:title", title), ("og:description", desc)):
        page = set_meta(page, prop, val)
    if write_if_changed(index, page):
        changed.append("docs/index.html")

    t, d = html.escape(title, quote=True), html.escape(desc, quote=True)
    preview = DOCS / "preview" / f"{mmdd}.html"
    if write_if_changed(preview, f'''<!doctype html>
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
<meta property="og:url" content="{SITE}preview/{mmdd}.html">
<meta http-equiv="refresh" content="0; url=../">
</head>
<body><a href="../">8366 Go Hiking!</a></body>
</html>
'''):
        changed.append(f"docs/preview/{mmdd}.html")
    return changed


# ---------- --auto ----------

def strip_tags(s: str) -> str:
    return re.sub(r"\s+", " ", html.unescape(re.sub(r"<[^>]+>", "", html.unescape(s)))).strip()


def parse_plans(page: str) -> list:
    plans = []
    for m in re.finditer(r'<section\b([^>]*\bclass="plan"[^>]*)>(.*?)</section>', page, re.S):
        attrs = dict(re.findall(r'([\w-]+)="([^"]*)"', m.group(1)))
        if "data-date" not in attrs:
            continue
        poster = re.search(r'<a\b[^>]*class="poster"[^>]*href="([^"]+)"', m.group(2)) or \
            re.search(r'<a\b[^>]*href="([^"]+)"[^>]*class="poster"', m.group(2))
        attrs["poster"] = poster.group(1) if poster else ""
        plans.append(attrs)
    return sorted(plans, key=lambda p: p["data-date"])


def derive_title(label: str, meet: str) -> str:
    md = re.match(r"\s*(\d+)/(\d+)\s*[（(]([^）)])[）)]", html.unescape(label))
    day = f"{md.group(1)}/{md.group(2)}({md.group(3)})" if md else strip_tags(label)
    text = strip_tags(meet)
    tm = re.match(r"(\d{1,2}):(\d{2})\s*(.*)", text)
    when, rest = (f"{int(tm.group(1))}:{tm.group(2)}", tm.group(3)) if tm else ("", text)
    place = re.split(r"集合|搭|，|,|。", rest)[0].strip()
    place = re.sub(r"\s*(\d+)\s*號出口", r"#\1出口", place).replace(" ", "")
    if place in ("臺北", "台北"):
        place += "車站"
    return f"8366 Go Hiking!  {day} {when}{place}"


def strip_url(u: str) -> str:
    return re.split(r"[?#]", u, maxsplit=1)[0]


def build_image(plan: dict, img: Path) -> str:
    icon = DOCS / strip_url(plan.get("data-art", ""))
    if not icon.is_file():
        raise SystemExit(f"icon not found for {plan['data-date']}: {icon}")
    mp = DOCS / strip_url(plan["poster"]) if plan.get("poster") else None
    with tempfile.TemporaryDirectory() as tmp:
        mapimg = None
        if mp and mp.is_file():
            if mp.suffix.lower() in (".jpg", ".jpeg", ".png"):
                mapimg = mp
            else:  # e.g. webp: convert to jpg first
                conv = Path(tmp) / "map.jpg"
                r = subprocess.run(["sips", "-s", "format", "jpeg", str(mp), "--out", str(conv)],
                                   capture_output=True)
                if r.returncode == 0 and conv.is_file():
                    mapimg = conv
        if mapimg is not None:
            try:
                compose(icon, mapimg, img)
                return "icon + map"
            except Exception as e:  # fall back to the icon alone
                print(f"compose with map failed ({e}); using icon only", file=sys.stderr)
        compose(icon, None, img)
        return "icon only"


def auto(today: str) -> int:
    page = (DOCS / "index.html").read_text(encoding="utf-8")
    plans = [p for p in parse_plans(page) if p["data-date"] >= today]
    if not plans:
        print(f"no outing on or after {today}; no change")
        return 0
    plan = plans[0]
    date = plan["data-date"]
    mmdd = date[5:7] + date[8:10]
    custom = {}
    cj = DOCS / "plans" / "og-cards.json"
    if cj.is_file():
        custom = json.loads(cj.read_text(encoding="utf-8")).get(date, {})
    # Topic first: LINE cuts the title after about 12 Chinese characters.
    topic = strip_tags(plan.get("data-title", ""))
    meet = derive_title(plan.get("data-label", ""), plan.get("data-meet", ""))
    title = custom.get("title") or (f"{int(date[5:7])}/{int(date[8:10])} {topic}｜8366 Go Hiking!" if topic else meet)
    desc = custom.get("desc") or (meet.removeprefix("8366 Go Hiking!").strip() if topic else "")

    changed = []
    img = DOCS / "plans" / f"og-{mmdd}.png"
    sidecar = img.with_suffix(".json")
    source_paths = [strip_url(plan.get("data-art", ""))]
    if plan.get("poster"):
        source_paths.append(strip_url(plan["poster"]))
    sources = []
    for source in source_paths:
        path = DOCS / source
        sources.append({"path": source, "sha1": hashlib.sha1(path.read_bytes()).hexdigest() if path.is_file() else None})
    record = {"date": date, "sources": sources}
    old_record = json.loads(sidecar.read_text(encoding="utf-8")) if sidecar.is_file() else None
    reason = None
    if not img.exists():
        reason = "image missing"
    elif old_record and old_record != record:
        reason = "date or source changed"
    elif not old_record:
        reason = "sidecar missing; recorded current image without rebuilding"
    if reason and (not img.exists() or old_record is not None):
        how = f"rebuilt: {reason}"
        how = build_image(plan, img)
        how = f"rebuilt: {reason} ({how})"
        changed.append(f"docs/plans/{img.name}")
    elif reason:
        how = reason
    else:
        how = "image and sources unchanged"
    if old_record != record:
        sidecar.parent.mkdir(parents=True, exist_ok=True)
        sidecar.write_text(json.dumps(record, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
        changed.append(f"docs/plans/{sidecar.name}")
    changed += apply_card(mmdd, title, desc)
    if not changed:
        print(f"no change ({date}: {title})")
    else:
        print(f"card set for {date} ({how}): " + ", ".join(changed))
    return 0


def today_taipei() -> str:
    return datetime.now(timezone(timedelta(hours=8))).strftime("%Y-%m-%d")


def main() -> int:
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument("--auto", action="store_true", help="pick the next outing from docs/index.html")
    ap.add_argument("--today", help="YYYY-MM-DD override for --auto (default: today in Asia/Taipei)")
    ap.add_argument("--date", help="MMDD of the outing, e.g. 1209")
    ap.add_argument("--title")
    ap.add_argument("--desc")
    ap.add_argument("--icon", type=Path)
    ap.add_argument("--map", type=Path)
    a = ap.parse_args()

    if a.auto:
        return auto(a.today or today_taipei())
    if not (a.date and a.title and a.desc):
        ap.error("--date, --title and --desc are required without --auto")
    img = DOCS / "plans" / f"og-{a.date}.png"
    if a.icon and a.map:
        compose(a.icon, a.map, img)
    if not img.exists():
        sys.exit(f"missing {img}; pass --icon and --map to build it")
    apply_card(a.date, a.title, a.desc)
    print(f"card set: {img.relative_to(ROOT)}, docs/index.html, docs/preview/{a.date}.html")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
