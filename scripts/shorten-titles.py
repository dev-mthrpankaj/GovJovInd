#!/usr/bin/env python3
"""Drop the " | GovJobUpdates" ending from <title>, og:title and twitter:title when the title is longer
than 60 characters. Google shows about 60 characters and adds the site name by itself.
Same rule as searchTitle() in scripts/hydrate-job-static-fallbacks.js. Safe to re-run."""
import glob, html, re, sys

SUFFIX = re.compile(r"\s*[|\-–—]\s*GovJobUpdates\s*$", re.I)

def short(raw):
    text = html.unescape(raw).strip()
    if len(text) <= 60 or not SUFFIX.search(text):
        return raw
    return SUFFIX.sub("", raw.strip())

def fix(page):
    s = page
    s = re.sub(r"(<title>)([^<]*)(</title>)", lambda m: m.group(1) + short(m.group(2)) + m.group(3), s, count=1)
    for key in ("og:title", "twitter:title"):
        s = re.sub(r'(<meta\s+(?:property|name)="%s"\s+content=")([^"]*)(")' % key, lambda m: m.group(1) + short(m.group(2)) + m.group(3), s)
        s = re.sub(r'(<meta\s+content=")([^"]*)("\s+(?:property|name)="%s")' % key, lambda m: m.group(1) + short(m.group(2)) + m.group(3), s)
    return s

changed = 0
for path in glob.glob("**/*.html", recursive=True):
    if path.startswith((".git", "node_modules")):
        continue
    src = open(path, encoding="utf-8").read()
    out = fix(src)
    if out != src:
        changed += 1
        if "--write" in sys.argv:
            open(path, "w", encoding="utf-8").write(out)
print(("Updated" if "--write" in sys.argv else "Would update"), changed, "pages")
