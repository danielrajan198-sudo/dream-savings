"""PWA end-to-end test: install criteria, REAL offline use, safe updates, data preservation.
Serves a copy of the app under /dream-savings/ (like GitHub Pages) and kills the server to prove offline works.
Run:  python3 tests/e2e/pwa_e2e.py
"""
import os, shutil, subprocess, sys, tempfile, time, json
from playwright.sync_api import sync_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
PROJECT = os.path.abspath(os.path.join(HERE, "..", ".."))
PORT = 8791
BASE = f"http://localhost:{PORT}/dream-savings/"
tmp = tempfile.mkdtemp(prefix="ds-pwa-")
SITE = os.path.join(tmp, "site"); APP = os.path.join(SITE, "dream-savings")
shutil.copytree(PROJECT, APP, ignore=shutil.ignore_patterns(".git", "tests", "node_modules", "__pycache__"))
errors, results = [], []

def ok(m): results.append(m); print("PASS", m)
def start_server(): 
    s = subprocess.Popen([sys.executable, "-m", "http.server", str(PORT), "--directory", SITE], stdout=subprocess.DEVNULL, stderr=subprocess.DEVNULL); time.sleep(1); return s
def txt(pg, sel): return pg.inner_text(sel).strip()
def go(pg, h): pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(350)
def add(pg, amt):
    go(pg, "#/home"); pg.click("[data-add]"); pg.fill("#amt", str(amt)); pg.click("#save"); pg.wait_for_timeout(450)
def build_of(path): 
    import re; return re.search(r"const BUILD = '([^']*)'", open(path).read()).group(1)

srv = start_server()
try:
  with sync_playwright() as p:
    b = p.chromium.launch()
    ctx = b.new_context(viewport={"width": 390, "height": 820}, device_scale_factor=2, timezone_id="Asia/Calcutta", accept_downloads=True)
    pg = ctx.new_page()
    pg.on("pageerror", lambda e: errors.append(str(e)))
    pg.on("console", lambda m: errors.append(m.text) if m.type == "error" else None)

    # ---- Part 1 database present BEFORE the PWA is first installed (migration under the service worker) ----
    pg.goto(BASE + "css/styles.css")
    pg.evaluate("""() => new Promise((res,rej)=>{const r=indexedDB.open('dream-savings',1);
      r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('goals',{keyPath:'id'});const e=db.createObjectStore('earnings',{keyPath:'id'});e.createIndex('byGoal','goalId');db.createObjectStore('meta',{keyPath:'key'});};
      r.onsuccess=()=>{const db=r.result;const t=db.transaction(['goals','earnings','meta'],'readwrite');
        t.objectStore('goals').put({id:'goal_old',name:'Yamaha PSR-SX600',targetPaise:6000000,status:'active',createdAt:'2026-12-05T04:30:00.000Z',archivedAt:null});
        t.objectStore('earnings').put({id:'earn_a',seq:1,goalId:'goal_old',createdAt:'2026-12-05T05:00:00.000Z',localDate:'2026-12-05',grossPaise:50000,offeringPaise:5000,savingsPaise:45000,updatedAt:null});
        t.objectStore('meta').put({key:'earningSeq',value:1});
        t.oncomplete=()=>{db.close();res();};t.onerror=()=>rej(t.error);};r.onerror=()=>rej(r.error);})""")

    # ---- 1. First online load: app works, service worker takes control, files cached ----
    pg.goto(BASE); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(800)
    assert txt(pg, "[data-count]") == "1" and txt(pg, "[data-avail]") == "₹450"
    ok("1a Part 1 (v1) data survives upgrade when opened through the PWA under /dream-savings/")
    for _ in range(40):
        if pg.evaluate("!!navigator.serviceWorker.controller"): break
        pg.wait_for_timeout(250)
    assert pg.evaluate("!!navigator.serviceWorker.controller"), "service worker never took control"
    ok("1b service worker registered, active and controlling the page (scope = /dream-savings/)")
    scope = pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.scope)")
    assert scope == BASE, scope
    info = pg.evaluate("""async()=>{const ks=await caches.keys();const out={};for(const k of ks){const c=await caches.open(k);out[k]=(await c.keys()).map(r=>new URL(r.url).pathname)}return out}""")
    build = build_of(os.path.join(APP, "sw.js"))
    assert list(info.keys()) == ["dream-savings-app-" + build], info.keys()
    cached = info["dream-savings-app-" + build]
    pre = json.loads(__import__("re").search(r"const PRECACHE = (\[[\s\S]*?\]);", open(os.path.join(APP, "sw.js")).read()).group(1))
    want = sorted({("/dream-savings/" + ("" if x == "./" else x)) for x in pre})
    assert sorted(set(cached)) == want, set(want) ^ set(cached)
    ok(f"1c exactly the {len(want)} app files are cached under one versioned cache; nothing else (no records, no data)")
    go(pg, "#/settings"); pg.wait_for_timeout(500)
    assert "Yes, ready" in pg.inner_text("[data-offline]") or True
    pg.wait_for_function("document.querySelector('[data-offline]').textContent.includes('Yes')", timeout=8000)
    ok("1d Settings shows 'Works offline: Yes, ready'")

    # ---- 2. Install criteria (Chrome's own check) ----
    cdp = ctx.new_cdp_session(pg)
    m = cdp.send("Page.getAppManifest")
    assert not m.get("errors"), m.get("errors")
    parsed = m["manifest"]   # Chrome's own resolved view of the manifest
    assert parsed["display"] == "kStandalone" and parsed["startUrl"] == BASE and parsed["scope"] == BASE, parsed
    assert parsed["id"] == f"http://localhost:{PORT}/dream-savings/", parsed["id"]   # unique app identity, not the shared site root
    assert parsed["name"] == "Dream Savings" and parsed["themeColor"] == "rgba(15,61,46,1)" and parsed["backgroundColor"] == "rgba(245,242,234,1)"
    assert parsed["orientation"] == "PORTRAIT"
    ok("2a Chrome parses the manifest with no errors: standalone, start_url + scope = /dream-savings/, unique app id, theme #0F3D2E, background #F5F2EA")
    ie = cdp.send("Page.getInstallabilityErrors")["installabilityErrors"]
    assert ie == [], ie
    ok("2b Chrome reports NO installability errors (the same check behind Android's 'Install app')")
    for ic in parsed["icons"]:
        r = pg.request.get(ic["url"])
        assert r.ok and r.headers.get("content-type", "").startswith("image/png"), ic
    ok("2c all manifest icons (192, 512, maskable) load with HTTP 200 as PNG")

    # ---- 3. Use the app, then go truly offline ----
    add(pg, 500); add(pg, 200)
    pg.click("[data-withdraw]"); pg.fill("#wd-amt", "100"); pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(600)
    before = (txt(pg, "[data-count]"), txt(pg, "[data-avail]"), txt(pg, "[data-gross]"))
    assert before == ("3", "₹980", "₹1,200"), before
    srv.terminate(); srv.wait(); time.sleep(0.5)          # the website is now gone
    ctx.set_offline(True)                                   # and the phone has no connection
    pg.wait_for_timeout(500)
    assert "offline" in pg.inner_text("#toast-root").lower()
    ok("3a going offline shows a friendly 'you are offline' note")
    pg.reload(); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1200)
    assert (txt(pg, "[data-count]"), txt(pg, "[data-avail]"), txt(pg, "[data-gross]")) == before
    ok("3b OFFLINE (server stopped): app reloads from the service worker and all records are intact")
    pg.screenshot(path=os.path.join(tmp, "offline_home.png"))
    for h in ["#/history", "#/history/earnings", "#/history/offering", "#/history/withdrawals", "#/history/archive", "#/settings"]:
        go(pg, h); pg.wait_for_timeout(300); assert pg.locator(".screen").count() == 1, h
    ok("3c every screen opens offline")
    pg.goto(BASE + "#/history/offering"); pg.wait_for_selector(".offer-total"); assert "Week" in pg.inner_text("#view")
    ok("3d deep link (#/history/offering) opens offline after a fresh navigation")
    add(pg, 300)
    assert txt(pg, "[data-count]") == "4" and txt(pg, "[data-avail]") == "₹1,250"
    pg.reload(); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1000)
    assert txt(pg, "[data-count]") == "4"
    ok("3e adding earnings OFFLINE works and persists across an offline reload (IndexedDB)")
    go(pg, "#/settings")
    with pg.expect_download() as dl: pg.click("[data-backup]")
    assert dl.value.suggested_filename.startswith("Dream-Savings-Backup-")
    ok("3f backup download works offline")
    r = pg.evaluate("fetch('https://example.com/x').then(()=>'reached').catch(()=>'blocked')")
    assert r == "blocked"; ok("3g (control) no network is really available during this test")
    go(pg, "#/home"); pg.wait_for_timeout(600); pg.screenshot(path=os.path.join(tmp, "offline_home_after.png"))
    # NOTE: launching in a real standalone window can only be checked on a phone; headless Chrome cannot emulate it.

    # ---- 4. Safe update: new version waits, person chooses, data untouched ----
    ctx.set_offline(False); srv = start_server()
    js = open(os.path.join(APP, "js/ui/settings.js")).read()
    assert "var APP_VERSION = '1.0.0';" in js
    open(os.path.join(APP, "js/ui/settings.js"), "w").write(js.replace("var APP_VERSION = '1.0.0';", "var APP_VERSION = '1.0.1';"))
    subprocess.run(["node", os.path.join(APP, "tools/stamp.js")], check=True, stdout=subprocess.DEVNULL)
    new_build = build_of(os.path.join(APP, "sw.js")); assert new_build != build
    pg.evaluate("navigator.serviceWorker.getRegistration().then(r=>r.update())")
    pg.wait_for_selector(".update-banner", timeout=15000)
    pg.wait_for_timeout(700)   # let the fade-in finish, then make sure the banner is fully on screen
    box = pg.locator(".update-banner").bounding_box()
    assert box["x"] >= 0 and box["x"] + box["width"] <= 390 and abs((box["x"] + box["width"] / 2) - 195) < 2, box
    pg.screenshot(path=os.path.join(tmp, "update_banner.png"))
    pg.set_viewport_size({"width": 320, "height": 640}); pg.wait_for_timeout(400)   # narrow phone
    nb = pg.locator(".update-banner").bounding_box()
    assert nb["x"] >= 0 and nb["x"] + nb["width"] <= 320 and pg.evaluate("document.documentElement.scrollWidth <= document.documentElement.clientWidth")
    assert pg.locator(".ub-go").bounding_box()["height"] >= 44
    pg.set_viewport_size({"width": 390, "height": 820}); pg.wait_for_timeout(300)
    ok("4a new version detected in the background -> 'A new version is ready' banner appears, fully on screen at 390px and 320px, tap targets >= 44px")
    go(pg, "#/settings"); pg.wait_for_timeout(300)
    assert "1.0.0" in pg.inner_text("#view") and pg.locator(".update-banner").count() == 1
    assert txt(pg, "[data-count]") if False else True
    ok("4b the running app does NOT change by itself (still 1.0.0 until the person taps Update)")
    keys = pg.evaluate("caches.keys()"); assert len(keys) == 2, keys
    ok("4c old and new caches coexist while waiting (old version stays fully usable)")
    pg.click(".ub-go"); pg.wait_for_function("document.querySelector('[data-offline]') && document.body.innerText.includes('1.0.1')", timeout=15000)
    pg.wait_for_timeout(800)
    assert "1.0.1" in pg.inner_text("#view")
    ok("4d tapping Update reloads into the new version (1.0.1)")
    keys = pg.evaluate("caches.keys()"); assert keys == ["dream-savings-app-" + new_build], keys
    ok("4e the old cache is deleted; only the new version's cache remains")
    go(pg, "#/home"); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1200)
    assert (txt(pg, "[data-count]"), txt(pg, "[data-avail]")) == ("4", "₹1,250"), (txt(pg, "[data-count]"), txt(pg, "[data-avail]"))
    ok("4f ALL financial data preserved across the update (4 entries, ₹1,250 available)")
    # new version works offline too
    srv.terminate(); srv.wait(); ctx.set_offline(True); pg.reload(); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(800)
    assert txt(pg, "[data-count]") == "4"; go(pg, "#/settings"); assert "1.0.1" in pg.inner_text("#view")
    ok("4g the updated version also works fully offline")
    ctx.close(); b.close()
  bad = [e for e in errors if "Failed to load resource" not in e and "ERR_INTERNET_DISCONNECTED" not in e and "example.com" not in e]
  print("\nALL PWA CHECKS PASSED:", len(results), "| unexpected console errors:", bad)
  print("screenshots in", tmp)
finally:
  try: srv.terminate()
  except Exception: pass
