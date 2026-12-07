"""Generate the app icons (original artwork: a gold savings ring around a neutral star).
Run:  python3 tools/make-icons.py      (needs Python Playwright + Chromium; only for regenerating icons)
"""
import os, math
from playwright.sync_api import sync_playwright

OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), "..", "icons")
FOREST, GOLD, CREAM = "#0F3D2E", "#C9A24B", "#F3E8C8"
R = 170
CIRC = 2 * math.pi * R

def art(scale=1.0):
    # A neutral four-point star ("dream") inside a gold progress ring. No object tied to any one goal.
    star = ("M256 150 C262 220 292 250 362 256 C292 262 262 292 256 362 "
            "C250 292 220 262 150 256 C220 250 250 220 256 150 Z")
    return f'''<g transform="translate(256 256) scale({scale}) translate(-256 -256)">
  <circle cx="256" cy="256" r="{R}" fill="none" stroke="#FFFFFF" stroke-opacity=".16" stroke-width="30"/>
  <circle cx="256" cy="256" r="{R}" fill="none" stroke="{GOLD}" stroke-width="30" stroke-linecap="round"
          stroke-dasharray="{CIRC*0.72:.2f} {CIRC:.2f}" transform="rotate(-90 256 256)"/>
  <path d="{star}" fill="{CREAM}"/>
</g>'''

def svg(size, rx, scale=1.0):
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="{size}" height="{size}">'
            f'<rect width="512" height="512" rx="{rx}" fill="{FOREST}"/>{art(scale)}</svg>')

def main():
    os.makedirs(OUT, exist_ok=True)
    with open(os.path.join(OUT, "icon.svg"), "w") as f:
        f.write(svg(512, 112))
    jobs = [  # filename, size, corner radius (in 512 units), art scale
        ("icon-192.png", 192, 112, 1.0),
        ("icon-512.png", 512, 112, 1.0),
        ("icon-maskable-192.png", 192, 0, 0.9),   # full-bleed, art inside the safe zone
        ("icon-maskable-512.png", 512, 0, 0.9),
        ("apple-touch-icon.png", 180, 0, 1.0),    # iOS rounds the corners itself
        ("icon-32.png", 32, 112, 1.0),
    ]
    with sync_playwright() as p:
        b = p.chromium.launch()
        for name, size, rx, sc in jobs:
            pg = b.new_page(viewport={"width": size, "height": size}, device_scale_factor=1)
            pg.set_content(f'<body style="margin:0;background:transparent">{svg(size, rx, sc)}</body>')
            pg.screenshot(path=os.path.join(OUT, name), omit_background=True, clip={"x": 0, "y": 0, "width": size, "height": size})
            pg.close()
        b.close()
    print("icons written to", os.path.normpath(OUT))

main()
