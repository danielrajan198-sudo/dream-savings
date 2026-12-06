import os, subprocess, time, sys, tempfile
HERE=os.path.dirname(os.path.abspath(__file__)); PROJECT=os.path.abspath(os.path.join(HERE,"..",".."))
OUT=tempfile.mkdtemp(prefix="ds-e2e1-")
from playwright.sync_api import sync_playwright

srv = subprocess.Popen(["python3","-m","http.server","8765","--directory",PROJECT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
errors=[]
try:
    with sync_playwright() as p:
        b = p.chromium.launch()
        ctx = b.new_context(viewport={"width":390,"height":800}, device_scale_factor=2, timezone_id="Asia/Calcutta")
        pg = ctx.new_page()
        pg.on("pageerror", lambda e: errors.append(str(e)))
        pg.on("console", lambda m: errors.append(m.text) if m.type=="error" else None)
        pg.goto("http://localhost:8765/index.html")
        pg.wait_for_selector("[data-goal]")
        assert pg.inner_text("[data-goal]")=="Yamaha PSR-SX600"
        assert "60,000" in pg.inner_text("[data-target]")
        assert pg.inner_text("[data-count]")=="0"
        # add 500
        pg.click("[data-add]"); pg.fill("#amt","500")
        assert pg.inner_text("#p-off")=="₹50" and pg.inner_text("#p-sav")=="₹450"
        pg.click("#save"); pg.wait_for_timeout(1500)
        assert pg.inner_text("[data-avail]")=="₹450", pg.inner_text("[data-avail)]") if False else pg.inner_text("[data-avail]")
        assert pg.inner_text("[data-offering]")=="₹50"
        assert pg.inner_text("[data-gross]")=="₹500"
        assert pg.inner_text("[data-pct]")=="0.75", pg.inner_text("[data-pct]")
        # add 200 via chip, same day
        pg.click("[data-add]"); pg.click("[data-amt='200']"); pg.click("#save"); pg.wait_for_timeout(1500)
        assert pg.inner_text("[data-count]")=="2"
        assert pg.inner_text("[data-avail]")=="₹630"
        pg.wait_for_timeout(3500); pg.screenshot(path=os.path.join(OUT,"home.png"), full_page=True)
        # invalid
        pg.click("[data-add]"); pg.click("#save")
        assert pg.inner_text("#err")!="" ; pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        # history
        pg.click("a[data-tab=history]"); pg.wait_for_selector(".card-link")
        assert pg.locator(".card-link").count()==4
        pg.screenshot(path=os.path.join(OUT,"history.png"))
        pg.click("a[href='#/history/earnings']"); pg.wait_for_selector(".entry")
        assert pg.locator(".entry").count()==2
        pg.screenshot(path=os.path.join(OUT,"earnings.png"))
        # edit entry #1 (older, second in list) to 300
        pg.locator("[data-edit]").nth(1).click(); pg.fill("#amt","300"); pg.click("#save"); pg.wait_for_timeout(600)
        assert pg.locator(".tag").count()==1
        # delete newest with confirm: cancel first
        pg.locator("[data-del]").nth(0).click(); pg.wait_for_selector(".dialog")
        pg.screenshot(path=os.path.join(OUT,"confirm.png"))
        pg.click("[data-cancel].btn"); pg.wait_for_timeout(500)
        assert pg.locator(".entry").count()==2
        pg.locator("[data-del]").nth(0).click(); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(600)
        assert pg.locator(".entry").count()==1
        # persistence after reload
        pg.goto("http://localhost:8765/index.html#/home"); pg.reload(); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1500)
        assert pg.inner_text("[data-count]")=="1"
        assert pg.inner_text("[data-avail]")=="₹270", pg.inner_text("[data-avail]")
        pg.click("a[data-tab=settings]"); pg.wait_for_selector(".panel"); pg.screenshot(path=os.path.join(OUT,"settings.png"))
        pg.goto("http://localhost:8765/index.html#/history/offering"); pg.reload(); pg.wait_for_selector(".offer-total")
        b.close()
    print("E2E PASS; console errors:", errors)
finally:
    srv.terminate()
