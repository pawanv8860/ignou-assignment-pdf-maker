"""IGNOU की Current Assignments टेबल पढ़कर courses.json बनाता है।
GitHub Action इसे रोज़ चलाता है (.github/workflows/update-courses.yml)।"""
import json
import sys
import urllib.request
from datetime import datetime, timezone
from html.parser import HTMLParser
from urllib.parse import urljoin, urlsplit

URL = "https://www.ignou.ac.in/studentService/download/assignments"
BASE = "https://www.ignou.ac.in"
OUT = "courses.json"


class TableParser(HTMLParser):
    def __init__(self):
        super().__init__()
        self.rows, self.row, self.cell, self.href, self.in_tbody = [], None, None, None, False

    def handle_starttag(self, tag, attrs):
        a = dict(attrs)
        if tag == "tbody":
            self.in_tbody = True
        elif tag == "tr" and self.in_tbody:
            self.row = []
        elif tag == "td" and self.row is not None:
            self.cell, self.href = [], None
        elif tag == "a" and self.cell is not None and "viewFile" in (a.get("href") or ""):
            self.href = a["href"]

    def handle_endtag(self, tag):
        if tag == "td" and self.cell is not None:
            self.row.append((" ".join("".join(self.cell).split()), self.href))
            self.cell = None
        elif tag == "tr" and self.row is not None:
            self.rows.append(self.row)
            self.row = None
        elif tag == "tbody":
            self.in_tbody = False

    def handle_data(self, data):
        if self.cell is not None:
            self.cell.append(data)


def date_key(s):
    try:
        return datetime.strptime(s, "%d-%m-%Y")
    except ValueError:
        return datetime.min


def main():
    req = urllib.request.Request(URL, headers={"User-Agent": "Mozilla/5.0 (assignment-helper course list)"})
    html = urllib.request.urlopen(req, timeout=180).read().decode("utf-8", "replace")
    p = TableParser()
    p.feed(html)

    items = []
    for r in p.rows:
        if len(r) < 11 or not r[4][1]:
            continue
        full = urljoin(BASE + "/", r[4][1])
        if urlsplit(full).netloc.lower() not in ("www.ignou.ac.in", "ignou.ac.in"):
            continue
        path = urlsplit(full).path
        # [course, programme, medium, pdf path, valid session, June TEE due, Dec TEE due, last modified]
        items.append([r[2][0], r[1][0], r[3][0], path, r[5][0], r[8][0], r[9][0], r[10][0]])

    if len(items) < 1000:
        print(f"Only {len(items)} rows found - IGNOU page may have changed. Not updating.")
        sys.exit(1)

    items.sort(key=lambda x: date_key(x[7]), reverse=True)

    try:
        with open(OUT, encoding="utf-8") as f:
            if json.load(f).get("items") == items:
                print("No change.")
                return
    except (FileNotFoundError, ValueError, AttributeError):
        pass

    data = {"updated": datetime.now(timezone.utc).strftime("%Y-%m-%d"), "base": BASE, "items": items}
    with open(OUT, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    print(f"Saved {len(items)} assignments.")


if __name__ == "__main__":
    main()
