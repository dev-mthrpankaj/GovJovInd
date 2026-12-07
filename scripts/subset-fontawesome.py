#!/usr/bin/env python3
"""
Font Awesome subset for GovJobUpdates.

Every page loads Assets/vendor/fontawesome/css/all.min.css. The full Font Awesome 6.0.0 set costs
~312 KB per page (CSS 87 KB + solid font 124 KB + brands font 102 KB) for the few hundred icons the
site uses. This script keeps only the icons that appear somewhere in the site and writes:

  Assets/vendor/fontawesome/css/all.min.css          (same path, so no page has to change)
  Assets/vendor/fontawesome/webfonts/*.subset.woff2  (only the glyphs in use)

Source files it never changes:
  Assets/vendor/fontawesome/css/all.full.min.css     (the original Font Awesome CSS)
  Assets/vendor/fontawesome/webfonts/fa-*.woff2/.ttf (the original fonts; old cached CSS still finds them)

Run after adding a new icon:   python3 scripts/subset-fontawesome.py
Check only (exit 1 if an icon used in the site is missing from the subset):
                               python3 scripts/subset-fontawesome.py --check
Needs: pip install fonttools brotli
"""
import os
import re
import sys
import hashlib

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), ".."))
FA = os.path.join(ROOT, "Assets", "vendor", "fontawesome")
FULL_CSS = os.path.join(FA, "css", "all.full.min.css")
OUT_CSS = os.path.join(FA, "css", "all.min.css")
FONTS = {  # family keyword in @font-face -> source font
    "solid": "fa-solid-900",
    "regular": "fa-regular-400",
    "brands": "fa-brands-400",
}
SCAN_EXT = (".html", ".js", ".css", ".json")
SKIP_DIRS = {".git", "node_modules", "vendor", ".github"}
# Icon names built at run time from parts, so a plain text search cannot see them.
DYNAMIC = {"play", "pause", "crown", "medal"}
# Names from newer Font Awesome versions that the site uses but 6.0.0 does not have.
# Without these the icons render as blank space (61 pages use shield-halved, 26 use x-twitter).
ALIASES = {
    "shield-halved": "shield-alt",
    "x-twitter": "twitter",
    "chart-simple": "chart-bar",
    "mobile-screen": "mobile-alt",
    "mobile-screen-button": "mobile-alt",
    "laptop-file": "laptop",
    "file-circle-question": "circle-question",
}
# Utility classes that are not icons (sizes, animations, styles).
NOT_ICONS = re.compile(r"^(\d*x|xs|sm|lg|xl|2xs|2xl|fw|ul|li|border|inverse|pull-left|pull-right|spin|spin-pulse|spin-reverse|pulse|"
                       r"beat|beat-fade|bounce|fade|flip|shake|rotate-\d+|rotate-by|flip-horizontal|flip-vertical|flip-both|"
                       r"stack|stack-1x|stack-2x|sr-only|sr-only-focusable|solid|regular|brands|light|thin|duotone|swap-opacity|"
                       r"layers|layers-text|layers-counter|style-family)$")


def used_icons():
    names = set(DYNAMIC)
    codepoints = set()
    rx = re.compile(r"\bfa-([a-z0-9]+(?:-[a-z0-9]+)*)")
    cp_rx = re.compile(r"content\s*:\s*['\"]\\([ef][0-9a-f]{3})['\"]", re.I)
    for base, dirs, files in os.walk(ROOT):
        dirs[:] = [d for d in dirs if d not in SKIP_DIRS]
        for name in files:
            if not name.endswith(SCAN_EXT):
                continue
            path = os.path.join(base, name)
            try:
                text = open(path, encoding="utf-8", errors="ignore").read()
            except OSError:
                continue
            names.update(m for m in rx.findall(text) if not NOT_ICONS.match(m))
            if name.endswith(".css"):
                codepoints.update(int(c, 16) for c in cp_rx.findall(text))
    return names, codepoints


def split_rules(css):
    """Top-level rules of a minified stylesheet (at-rule blocks kept whole)."""
    out, depth, start = [], 0, 0
    for i, ch in enumerate(css):
        if ch == "{":
            depth += 1
        elif ch == "}":
            depth -= 1
            if depth == 0:
                out.append(css[start:i + 1])
                start = i + 1
    return out


ICON_RULE = re.compile(r'^((?:\.fa-[a-z0-9-]+:(?:before|after),?)+)\{content:"\\([0-9a-f]{1,5})"\}$')


def build(check_only=False):
    full = open(FULL_CSS, encoding="utf-8").read()
    header = full[: full.index("*/") + 2] if full.startswith("/*") else ""
    body = full[len(header):]
    names, extra_cps = used_icons()

    kept, icon_cps, known, codes = [], set(extra_cps), set(), {}
    for rule in split_rules(body):
        m = ICON_RULE.match(rule)
        if not m:
            if rule.startswith("@font-face"):
                continue  # rewritten below
            kept.append(rule)
            continue
        selectors = [s for s in m.group(1).split(",") if s]
        rule_names = {re.match(r"\.fa-([a-z0-9-]+):", s).group(1) for s in selectors}
        known.update(rule_names)
        for n in rule_names:
            codes[n] = m.group(2)
        hit = [s for s in selectors if re.match(r"\.fa-([a-z0-9-]+):", s).group(1) in names]
        if hit:
            kept.append(",".join(hit) + '{content:"\\%s"}' % m.group(2))
            icon_cps.add(int(m.group(2), 16))

    for alias, target in ALIASES.items():
        if alias in names and alias not in known and target in codes:
            kept.append('.fa-%s:before{content:"\\%s"}' % (alias, codes[target]))
            icon_cps.add(int(codes[target], 16))
            known.add(alias)

    missing = sorted(n for n in names if n not in known and not NOT_ICONS.match(n))
    if check_only:
        current = open(OUT_CSS, encoding="utf-8").read() if os.path.exists(OUT_CSS) else ""
        absent = sorted(n for n in names if n in known and f".fa-{n}:" not in current)
        if absent:
            print("Icons used in the site but missing from the subset:", ", ".join(absent))
            print("Run: python3 scripts/subset-fontawesome.py")
            return 1
        print(f"Font Awesome subset is current ({len(names & known)} icons).")
        return 0

    from fontTools import subset
    from fontTools.ttLib import TTFont

    faces = []
    for key, base in FONTS.items():
        src = os.path.join(FA, "webfonts", base + ".ttf")  # the woff2 originals use a brotli stream some decoders reject
        font = TTFont(src)
        cmap = font.getBestCmap()
        cps = sorted(c for c in icon_cps if c in cmap)
        if not cps:
            continue
        options = subset.Options()
        options.flavor = "woff2"
        options.layout_features = []
        options.name_IDs = ["*"]
        options.notdef_outline = True
        sub = subset.Subsetter(options)
        sub.populate(unicodes=cps)
        sub.subset(font)
        tmp = os.path.join(FA, "webfonts", base + ".subset.tmp")
        font.flavor = "woff2"
        font.save(tmp)
        digest = hashlib.sha1(open(tmp, "rb").read()).hexdigest()[:8]
        name = f"{base}.{digest}.woff2"
        for old in os.listdir(os.path.join(FA, "webfonts")):
            if old.startswith(base + ".") and old.endswith(".woff2") and old != name and old != base + ".woff2":
                os.remove(os.path.join(FA, "webfonts", old))
        os.replace(tmp, os.path.join(FA, "webfonts", name))
        faces.append((key, name, len(cps)))

    face_css = []
    families = {
        "solid": [('"Font Awesome 6 Free"', "900"), ('"Font Awesome 5 Free"', "900"), ('"FontAwesome"', None)],
        "regular": [('"Font Awesome 6 Free"', "400"), ('"Font Awesome 5 Free"', "400")],
        "brands": [('"Font Awesome 6 Brands"', "400"), ('"Font Awesome 5 Brands"', "400"), ('"FontAwesome"', None)],
    }
    for key, name, _ in faces:
        for family, weight in families[key]:
            w = f"font-weight:{weight};" if weight else ""
            face_css.append('@font-face{font-family:%s;font-style:normal;%sfont-display:block;src:url(../webfonts/%s) format("woff2")}' % (family, w, name))

    note = "/* Subset by scripts/subset-fontawesome.py: only icons used on govjobupdates.com. Full set: all.full.min.css */"
    out = header + "\n" + note + "\n" + "".join(face_css) + "".join(kept)
    open(OUT_CSS, "w", encoding="utf-8").write(out)
    total = sum(os.path.getsize(os.path.join(FA, "webfonts", n)) for _, n, _ in faces)
    print(f"Icons in use: {len(names & known)}; CSS {len(out) // 1024} KB; fonts {total // 1024} KB "
          + ", ".join(f"{k} {c} glyphs" for k, _, c in faces))
    if missing:
        print("Names that look like icons but are not in Font Awesome 6.0.0 (ignored):", ", ".join(missing[:40]))
    return 0


if __name__ == "__main__":
    sys.exit(build(check_only="--check" in sys.argv))
