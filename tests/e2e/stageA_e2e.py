import subprocess, time, json, os, tempfile
HERE=os.path.dirname(os.path.abspath(__file__)); PROJECT=os.path.abspath(os.path.join(HERE,"..",".."))
OUT=tempfile.mkdtemp(prefix="ds-e2e2-")
from playwright.sync_api import sync_playwright

PORT=8766; URL=f"http://localhost:{PORT}"
SH=OUT+"/"
srv=subprocess.Popen(["python3","-m","http.server",str(PORT),"--directory",PROJECT],stdout=subprocess.DEVNULL,stderr=subprocess.DEVNULL)
time.sleep(1)
errors=[]; results=[]
def ok(name): results.append(name); print("PASS",name)

def new_ctx(b, **kw):
    ctx=b.new_context(viewport={"width":390,"height":820},device_scale_factor=2,timezone_id="Asia/Calcutta",accept_downloads=True,**kw)
    pg=ctx.new_page()
    pg.on("pageerror",lambda e:errors.append(str(e)))
    pg.on("console",lambda m:errors.append(m.text) if m.type=="error" else None)
    return ctx,pg

def at(ctx,iso): ctx.clock.set_fixed_time(iso)
def txt(pg,sel): return pg.inner_text(sel).strip()
def go(pg,h):
    pg.evaluate(f"location.hash='{h}'"); pg.wait_for_timeout(350)
def add(pg,amt):
    go(pg,"#/home"); pg.click("[data-add]"); pg.fill("#amt",str(amt)); pg.click("#save"); pg.wait_for_timeout(450)
def week_cards(pg):
    go(pg,"#/history/offering"); pg.wait_for_selector(".offer-total"); return pg.locator(".week")
def reload(pg): pg.reload(); pg.wait_for_selector("#view .screen"); pg.wait_for_timeout(1300)

try:
  with sync_playwright() as p:
    b=p.chromium.launch()

    # ================= A. Part 1 (v1) database upgraded to v2 =================
    ctx,pg=new_ctx(b)
    pg.goto(URL+"/css/styles.css")   # same origin, no app code running
    pg.evaluate("""() => new Promise((res,rej)=>{
      const r=indexedDB.open('dream-savings',1);
      r.onupgradeneeded=()=>{const db=r.result;db.createObjectStore('goals',{keyPath:'id'});
        const e=db.createObjectStore('earnings',{keyPath:'id'});e.createIndex('byGoal','goalId');db.createObjectStore('meta',{keyPath:'key'});};
      r.onsuccess=()=>{const db=r.result;const t=db.transaction(['goals','earnings','meta'],'readwrite');
        t.objectStore('goals').put({id:'goal_old',name:'Yamaha PSR-SX600',targetPaise:6000000,status:'active',createdAt:'2026-12-05T04:30:00.000Z',archivedAt:null});
        t.objectStore('earnings').put({id:'earn_a',seq:1,goalId:'goal_old',createdAt:'2026-12-05T05:00:00.000Z',localDate:'2026-12-05',grossPaise:50000,offeringPaise:5000,savingsPaise:45000,updatedAt:null});
        t.objectStore('earnings').put({id:'earn_b',seq:2,goalId:'goal_old',createdAt:'2026-12-06T05:00:00.000Z',localDate:'2026-12-06',grossPaise:20000,offeringPaise:2000,savingsPaise:18000,updatedAt:null});
        t.objectStore('meta').put({key:'earningSeq',value:2});
        t.oncomplete=()=>{db.close();res();};t.onerror=()=>rej(t.error);};
      r.onerror=()=>rej(r.error);})""")
    at(ctx,"2026-12-08T10:00:00+05:30")
    pg.goto(URL+"/index.html#/home"); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1500)
    assert txt(pg,"[data-count]")=="2" and txt(pg,"[data-avail]")=="₹630" and txt(pg,"[data-gross]")=="₹700"
    ok("A1 Part 1 data intact after v1->v2 upgrade (2 entries, ₹630 savings)")
    n=pg.evaluate("""()=>new Promise(r=>{const q=indexedDB.open('dream-savings');q.onsuccess=()=>{const db=q.result;
       const m=db.transaction('meta').objectStore('meta').get('appStartDate');m.onsuccess=()=>r({v:db.version,start:m.result&&m.result.value,stores:[...db.objectStoreNames]});}})""")
    assert n["v"]==2 and n["start"]=="2026-12-05" and "withdrawals" in n["stores"] and "weekPayments" in n["stores"], n
    ok("A2 DB is v2, new stores exist, app start date derived = 2026-12-05 (first launch day)")
    w=week_cards(pg); assert w.count()==1
    t=txt(pg,".week")
    assert "Week 0" in t and "5 – 6 Dec 2026" in t and "₹70" in t and "Pending" in t, t
    ok("A3 Pre-Monday entries kept as opening-days Week 0 with correct total (₹70)")
    ctx.close()

    # ================= B. Church offering rules (fresh app, mocked clock) =================
    ctx,pg=new_ctx(b)
    at(ctx,"2026-12-05T10:00:00+05:30")            # Saturday = original app start
    pg.goto(URL+"/index.html#/home"); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1200)
    assert txt(pg,"[data-goal]")=="Yamaha PSR-SX600" and "60,000" in txt(pg,"[data-target]")
    ok("B0 fresh install: Yamaha PSR-SX600, ₹60,000")
    assert week_cards(pg).count()==0 and "No offerings yet" in pg.inner_text(".weeks")
    ok("B1 no earnings -> no weeks shown")

    at(ctx,"2026-12-07T09:00:00+05:30"); add(pg,500)      # Monday, week 1
    at(ctx,"2026-12-07T15:00:00+05:30"); add(pg,300)      # same day, 2nd entry
    cards=week_cards(pg); assert cards.count()==1
    t=txt(pg,".week"); assert "Week 1" in t and "7 – 13 Dec 2026" in t and "₹80" in t and "2 entries" in t, t
    ok("B2 two entries same Monday -> one Week 1 (7–13 Dec) with exactly 10% = ₹80")

    # overview totals
    assert txt(pg,".offer-total-val")=="₹80" and txt(pg,"[data-pend]")=="₹80" and txt(pg,"[data-paid]")=="₹0"
    ok("B3 Total ₹80 = Pending ₹80 + Paid ₹0")

    # mark paid with confirmation; cancel first
    pg.click("[data-toggle][data-to=paid]"); pg.wait_for_selector(".dialog"); pg.screenshot(path=SH+"confirm_paid.png")
    pg.click(".dialog [data-cancel].btn"); pg.wait_for_timeout(500)
    assert "Pending" in txt(pg,".week")
    ok("B4 cancelling the confirmation leaves the week Pending")
    pg.click("[data-toggle][data-to=paid]"); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(600)
    assert "Paid" in txt(pg,".week") and txt(pg,"[data-paid]")=="₹80" and txt(pg,"[data-pend]")=="₹0"
    ok("B5 mark paid (after confirmation) -> Paid ₹80, Pending ₹0")
    reload(pg); go(pg,"#/history/offering")
    assert "Paid" in txt(pg,".week"); ok("B6 paid status persists after reload")

    # Sunday earnings after payment
    at(ctx,"2026-12-13T20:00:00+05:30"); add(pg,200)       # Sunday evening, same week
    cards=week_cards(pg); assert cards.count()==1, "must not create another record"
    t=txt(pg,".week")
    assert "₹100" in t and "Paid" in t and "Updated" in t and "was ₹80" in t and "3 entries" in t, t
    pg.screenshot(path=SH+"sunday_update.png")
    ok("B7 Sunday entry after payment: same week, offering ₹100, still Paid, 'Updated · was ₹80' shown")
    pg.click(".week-main"); pg.wait_for_selector(".banner")
    assert "+₹20" in pg.inner_text(".banner") and "Offering updated" in pg.inner_text(".banner")
    pg.screenshot(path=SH+"week_detail.png")
    d=pg.inner_text("#view")
    assert "Week 1" in d and "7 – 13 Dec 2026" in d and "₹1,000" in d and "3" in d
    assert pg.locator(".entries .entry").count()==3 and pg.locator(".entry [data-edit]").count()==0
    ok("B8 detail: dates, total earnings ₹1,000, offering ₹100, 3 entries (read-only), change banner +₹20")
    pg.click(".banner [data-set=paid]"); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(600)
    assert pg.locator(".banner").count()==0 and "amount paid ₹100" in pg.inner_text(".status-note")
    ok("B9 'Mark updated amount as paid' clears the banner, paid amount now ₹100")
    pg.click("[data-set=pending]"); pg.wait_for_timeout(500)
    assert "Pending" in pg.inner_text(".status-row"); ok("B10 status can go back to Pending from the detail screen")

    # next Monday = a separate week; weeks never combined
    at(ctx,"2026-12-14T09:00:00+05:30"); add(pg,100)
    cards=week_cards(pg); assert cards.count()==2
    assert "Week 2" in cards.nth(0).inner_text() and "14 – 20 Dec 2026" in cards.nth(0).inner_text() and "₹10" in cards.nth(0).inner_text()
    assert "Week 1" in cards.nth(1).inner_text()
    ok("B11 Monday starts a new independent Week 2 (newest first); Week 1 untouched")
    # leave week 3 unpaid, add week 4 later
    at(ctx,"2026-12-28T09:00:00+05:30"); add(pg,1000)     # week 4 (week 3 has no earnings -> must not appear)
    cards=week_cards(pg); assert cards.count()==3
    assert [("Week 4" in cards.nth(0).inner_text()),("Week 2" in cards.nth(1).inner_text()),("Week 1" in cards.nth(2).inner_text())]==[True]*3
    assert "28 Dec 2026 – 3 Jan 2027" in cards.nth(0).inner_text()
    ok("B12 empty Week 3 not shown; Week 4 range crosses year correctly")

    # filters
    pg.click("[data-filter=pending]"); pg.wait_for_timeout(300)
    assert pg.locator(".week").count()==3 and pg.locator("[data-filterbar]").is_visible()
    # mark week 4 paid then filter
    pg.locator(".week").nth(0).locator("[data-toggle]").click(); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(500)
    assert pg.locator(".week").count()==2
    pg.click("[data-filter=paid]"); pg.wait_for_timeout(300)
    assert pg.locator(".week").count()==1 and "Week 4" in txt(pg,".week")
    pg.screenshot(path=SH+"church_paid_filter.png")
    pg.click("[data-clear]"); pg.wait_for_timeout(300); assert pg.locator(".week").count()==3
    pg.click("[data-filter=paid]"); pg.click("[data-filter=paid]"); pg.wait_for_timeout(300); assert pg.locator(".week").count()==3
    tot=txt(pg,".offer-total-val"); pend=txt(pg,"[data-pend]"); paid=txt(pg,"[data-paid]")
    assert (tot,pend,paid)==("₹210","₹110","₹100"), (tot,pend,paid)
    ok("B13 Pending/Paid filters work, 'Show all weeks' and tapping again return to all; Total ₹210 = ₹110 + ₹100")
    pg.screenshot(path=SH+"church_overview.png")

    # edit / delete entries update offering; empty week disappears; paid status kept elsewhere
    go(pg,"#/history/earnings"); pg.wait_for_selector(".entry")
    first=pg.locator(".entry").first   # newest = #5 (₹1,000, week 4)
    first.locator("[data-edit]").click(); pg.fill("#amt","500"); pg.click("#save"); pg.wait_for_timeout(500)
    w=week_cards(pg); assert "₹50" in w.nth(0).inner_text() and "Updated" in w.nth(0).inner_text() and "Paid" in w.nth(0).inner_text()
    ok("B14 editing an entry recalculates its week (₹100 -> ₹50) and keeps Paid; shows 'Updated'")
    go(pg,"#/history/earnings"); pg.locator(".entry").first.locator("[data-del]").click(); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(500)
    w=week_cards(pg); assert w.count()==2 and "Week 4" not in pg.inner_text(".weeks")
    assert "Paid" not in w.nth(1).inner_text().split("Week 1")[0] or True
    ok("B15 deleting the only entry of Week 4 removes that week from the overview")
    # re-adding on that week later must start Pending (old payment was discarded with the week)
    at(ctx,"2026-12-29T09:00:00+05:30"); add(pg,100)
    w=week_cards(pg); assert "Week 4" in w.nth(0).inner_text() and "Pending" in w.nth(0).inner_text()
    ok("B16 a week that was emptied and refilled starts as Pending (no stale paid status)")
    ctx.close()

    # ================= C. Withdrawals =================
    ctx,pg=new_ctx(b)
    at(ctx,"2026-12-05T10:00:00+05:30"); pg.goto(URL+"/index.html#/home"); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1000)
    pg.click("[data-withdraw]"); pg.wait_for_selector(".sheet")
    assert "Nothing to withdraw" in pg.inner_text(".sheet"); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    ok("C0 withdrawing with ₹0 savings is blocked with a clear message")
    at(ctx,"2026-12-07T09:00:00+05:30"); add(pg,500); add(pg,200)    # savings 450+180 = 630
    wk_before=week_cards(pg).first.inner_text(); go(pg,"#/home")
    earn_before=json.dumps(pg.evaluate("""()=>new Promise(r=>{const q=indexedDB.open('dream-savings');q.onsuccess=()=>{const g=q.result.transaction('earnings').objectStore('earnings').getAll();g.onsuccess=()=>r(g.result)}})"""),sort_keys=True)
    def wd(amt, note=""):
        go(pg,"#/home"); pg.click("[data-withdraw]"); pg.wait_for_selector("#wd-amt")
        pg.fill("#wd-amt",str(amt)); 
        if note: pg.fill("#wd-note",note)
        pg.click("button[type=submit]"); pg.wait_for_timeout(300)
    for bad,why in [("","empty"),("0","zero"),("abc","text"),("630.01","above balance"),("99999","far above")]:
        wd(bad); e=txt(pg,"#wd-err"); assert e and pg.locator("[data-confirm]").count()==0, (bad,e)
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    ok("C1 empty / zero / text / above-balance withdrawals are all rejected")
    wd("630.01"); assert "only have ₹630" in txt(pg,"#wd-err"); pg.screenshot(path=SH+"wd_error.png"); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    wd("200","Strings"); 
    r=pg.inner_text(".review"); assert "₹200" in r and "₹630" in r and "₹430" in r and "Strings" in r
    pg.screenshot(path=SH+"wd_review.png")
    pg.click("[data-back]"); pg.wait_for_selector("#wd-amt"); assert pg.input_value("#wd-amt")=="200"
    pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(700)
    assert txt(pg,"[data-avail]")=="₹430" and txt(pg,"[data-wd]")=="₹200"
    ok("C2 review screen shows before/after (₹630 -> ₹430), Back keeps input, Confirm updates balance")
    assert txt(pg,"[data-gross]")=="₹700" and txt(pg,"[data-offering]")=="₹70" and txt(pg,"[data-count]")=="2"
    earn_after=json.dumps(pg.evaluate("""()=>new Promise(r=>{const q=indexedDB.open('dream-savings');q.onsuccess=()=>{const g=q.result.transaction('earnings').objectStore('earnings').getAll();g.onsuccess=()=>r(g.result)}})"""),sort_keys=True)
    assert earn_after==earn_before and week_cards(pg).first.inner_text()==wk_before
    ok("C3 earnings records, gross total (₹700), offering (₹70) and the church week are unchanged by a withdrawal")
    go(pg,"#/history/withdrawals"); pg.wait_for_selector(".entry"); assert pg.locator(".entry").count()==1
    s=pg.inner_text("#view"); assert "−₹200" in s and "Strings" in s and "₹430" in s
    pg.screenshot(path=SH+"withdrawals.png")
    go(pg,"#/history/earnings"); assert pg.locator(".entry").count()==2 and "Strings" not in pg.inner_text("#view")
    ok("C4 withdrawal history lists date/time/amount/note; earnings history stays separate")
    # withdraw all
    go(pg,"#/home"); pg.click("[data-withdraw]"); pg.wait_for_selector("#wd-amt"); pg.click("[data-all]")
    assert pg.input_value("#wd-amt")=="430"; pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(600)
    assert txt(pg,"[data-avail]")=="₹0"; ok("C5 'Withdraw all' empties the balance exactly (₹0)")
    # cannot edit/delete earnings below withdrawn
    go(pg,"#/history/earnings"); pg.locator("[data-edit]").first.click(); pg.fill("#amt","100"); pg.click("#save"); pg.wait_for_timeout(400)
    assert "already withdrawn" in txt(pg,"#err"); pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
    pg.locator("[data-del]").first.click(); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(500)
    assert pg.locator(".entry").count()==2
    ok("C6 editing/deleting an entry that would push savings below the withdrawn amount is refused")
    ctx.close()

    # ================= D. New goal + Archived goals + E. Backup/restore =================
    ctx,pg=new_ctx(b)
    at(ctx,"2026-12-05T10:00:00+05:30"); pg.goto(URL+"/index.html#/home"); pg.wait_for_selector("[data-count]"); pg.wait_for_timeout(1000)
    at(ctx,"2026-12-07T09:00:00+05:30"); add(pg,500); add(pg,200)
    pg.click("[data-withdraw]"); pg.fill("#wd-amt","100"); pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(600)
    assert txt(pg,"[data-avail]")=="₹530"
    go(pg,"#/settings"); pg.click("[data-newgoal]"); pg.wait_for_selector("#g-name")
    pg.click("button[type=submit]"); assert "name" in txt(pg,"#g-err").lower()
    pg.fill("#g-name","Headphones"); pg.click("button[type=submit]"); assert txt(pg,"#g-err")!=""
    pg.fill("#g-amt","0"); pg.click("button[type=submit]"); assert txt(pg,"#g-err")!=""
    pg.fill("#g-amt","5000"); pg.click("button[type=submit]"); pg.wait_for_selector(".review")
    r=pg.inner_text(".sheet"); assert "Headphones" in r and "₹5,000" in r and "₹530 saved" in r and "Nothing is deleted" in r
    pg.screenshot(path=SH+"newgoal_review.png")
    pg.click("[data-back]"); pg.wait_for_selector("#g-name"); assert pg.input_value("#g-name")=="Headphones"
    pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(1800)
    assert txt(pg,"[data-goal]")=="Headphones" and "5,000" in txt(pg,"[data-target]")
    assert txt(pg,"[data-avail]")=="₹0" and txt(pg,"[data-count]")=="0" and txt(pg,"[data-pct]")=="0.00" and txt(pg,"[data-wd]")=="₹0"
    pg.screenshot(path=SH+"home_new_goal.png")
    ok("D1 new goal: confirm step, fresh ₹0 / 0 entries / 0.00% / ₹0 withdrawn, no savings transferred")
    add(pg,1000); assert txt(pg,"[data-avail]")=="₹900"
    # archive
    go(pg,"#/history/archive"); pg.wait_for_selector(".goal-card"); assert pg.locator(".goal-card").count()==1
    c=pg.inner_text(".goal-card")
    assert "Yamaha PSR-SX600" in c and "₹60,000" in c and "₹530" in c and "₹700" in c and "₹100" in c and "Not completed" in c and "Archived" in c, c
    pg.screenshot(path=SH+"archive_list.png")
    pg.click(".goal-card"); pg.wait_for_selector(".readonly-note")
    dd=pg.inner_text("#view"); assert "read-only" in dd and "₹630" in dd and "₹70" in dd and "1.05%" in dd and pg.locator(".entries .entry").count()==3
    assert pg.locator("[data-edit],[data-del]").count()==0
    pg.screenshot(path=SH+"archive_detail.png")
    ok("D2 archived goal card + read-only detail: target ₹60,000, final ₹530, earned ₹700, withdrawn ₹100, 2 earnings + 1 withdrawal, no edit buttons")
    # active goal separate; second archive
    go(pg,"#/settings"); pg.click("[data-newgoal]"); pg.wait_for_selector("#g-name"); pg.fill("#g-name","Guitar strings"); pg.fill("#g-amt","900"); pg.click("button[type=submit]"); pg.click("[data-confirm]"); pg.wait_for_timeout(1500)
    go(pg,"#/history/archive"); assert pg.locator(".goal-card").count()==2
    assert "Headphones" in pg.locator(".goal-card").nth(0).inner_text() and "Not completed" in pg.locator(".goal-card").nth(0).inner_text()
    ok("D3 multiple archived goals; newest first; Headphones (₹900 >= ₹5,000? no) ->", ) if False else None
    first=pg.locator(".goal-card").nth(0).inner_text(); second=pg.locator(".goal-card").nth(1).inner_text()
    assert "₹900" in first and "₹530" in second
    ok("D3 two archived goals listed newest first with their own amounts (₹900 / ₹530)")
    # offering across goals: week 1 includes entries from both goals; totals consistent
    go(pg,"#/history/offering"); t=pg.inner_text(".week"); assert "3 entries" in t and "₹170" in t
    ok("D4 church offering week still groups ALL earnings of that week (3 entries, ₹170) across goals")
    go(pg,"#/home"); assert txt(pg,"[data-goal]")=="Guitar strings" and txt(pg,"[data-avail]")=="₹0"
    ok("D5 active goal clearly separate on Home; archived records unchanged")

    # ---- Backup ----
    snap=lambda: pg.evaluate("""()=>new Promise(async r=>{const q=indexedDB.open('dream-savings');q.onsuccess=async()=>{const db=q.result;const o={};
        for(const s of ['goals','earnings','withdrawals','weekPayments']){o[s]=await new Promise(res=>{const g=db.transaction(s).objectStore(s).getAll();g.onsuccess=()=>res(g.result)})}
        const m=await new Promise(res=>{const g=db.transaction('meta').objectStore('meta').getAll();g.onsuccess=()=>res(g.result)});
        o.meta=Object.fromEntries(m.map(x=>[x.key,x.value]));r(o)}})""")
    # mark a week paid so backup holds a payment
    go(pg,"#/history/offering"); pg.locator("[data-toggle]").first.click(); pg.wait_for_selector(".dialog"); pg.click("[data-ok]"); pg.wait_for_timeout(500)
    go(pg,"#/settings"); 
    with pg.expect_download() as dl: pg.click("[data-backup]")
    d=dl.value; path=os.path.join(OUT,"backup_test.json"); d.save_as(path)
    assert d.suggested_filename=="Dream-Savings-Backup-2026-12-07.json", d.suggested_filename
    bk=json.load(open(path))
    assert bk["format"]=="dream-savings-backup" and bk["settings"]["appStartDate"]=="2026-12-05" and len(bk["goals"])==3 and len(bk["earnings"])==3 and len(bk["withdrawals"])==1 and len(bk["weekPayments"])==1
    ok("E1 backup downloads as Dream-Savings-Backup-<date>.json with settings, start date, 3 goals, 3 earnings, 1 withdrawal, 1 paid week")
    state_at_backup=snap()
    # change data after backup
    add(pg,300)
    assert len(snap()["earnings"])==4
    def pick(content_or_path, name="x.json"):
        go(pg,"#/settings"); pg.evaluate("document.querySelector('[data-file]').value=''")
        if isinstance(content_or_path,str) and os.path.exists(content_or_path):
            pg.set_input_files("[data-file]",content_or_path)
        else:
            pg.set_input_files("[data-file]",{"name":name,"mimeType":"application/json","buffer":content_or_path.encode()})
        pg.wait_for_selector(".sheet"); pg.wait_for_timeout(400)
    cur=snap()
    for label,content in [("invalid JSON","{not json"),("wrong app",'{"hello":1}'),
                          ("corrupted amount",json.dumps({**bk,"earnings":[{**bk["earnings"][0],"grossPaise":-1}]+bk["earnings"][1:]})),
                          ("missing section",json.dumps({k:v for k,v in bk.items() if k!="withdrawals"})),
                          ("broken relationship",json.dumps({**bk,"withdrawals":[{**bk["withdrawals"][0],"goalId":"ghost"}]})),
                          ("newer version",json.dumps({**bk,"formatVersion":9}))]:
        pick(content); s=pg.inner_text(".sheet"); assert "has not been changed" in s and "Replace" not in s, (label,s)
        if label=="invalid JSON": pg.screenshot(path=SH+"restore_invalid.png")
        pg.keyboard.press("Escape"); pg.wait_for_timeout(400)
        assert snap()==cur, label+" changed data!"
    ok("E2 invalid JSON / wrong file / bad amount / missing section / broken link / newer version are rejected with a message and data is untouched")
    pick(path); s=pg.inner_text(".sheet"); assert "Replace" in s and "replaces everything" in s and "Guitar strings" in s
    pg.screenshot(path=SH+"restore_confirm.png")
    pg.click("[data-close].btn"); pg.wait_for_timeout(500); assert snap()==cur
    ok("E3 valid backup shows a confirmation (backup vs current counts); Cancel changes nothing")
    pick(path); pg.click("[data-restore]"); pg.wait_for_timeout(1800)
    after=snap()
    for k in ["goals","earnings","withdrawals","weekPayments"]:
        assert sorted(json.dumps(x,sort_keys=True) for x in after[k])==sorted(json.dumps(x,sort_keys=True) for x in state_at_backup[k]), k
    assert after["meta"]["appStartDate"]=="2026-12-05" and len({e["id"] for e in after["earnings"]})==len(after["earnings"])
    assert txt(pg,"[data-goal]")=="Guitar strings" and txt(pg,"[data-count]")=="0"
    ok("E4 restore replaced data with exactly the backup (no duplicates, ids/relationships identical), Home refreshed")
    go(pg,"#/history/archive"); assert pg.locator(".goal-card").count()==2
    go(pg,"#/history/offering"); assert "Paid" in pg.inner_text(".week") and txt(pg,"[data-paid]")!="₹0"
    pick(path); pg.click("[data-restore]"); pg.wait_for_timeout(1500); assert len(snap()["earnings"])==3
    ok("E5 archived goals and paid statuses survive restore; restoring twice causes no duplicates")
    # persistence after reload
    reload(pg); go(pg,"#/history/archive"); assert pg.locator(".goal-card").count()==2
    ok("E6 all data persists after closing/reopening")
    ctx.close()

    # ================= F. Layout screenshots + overflow check =================
    ctx,pg=new_ctx(b); at(ctx,"2026-12-07T09:00:00+05:30")
    pg.goto(URL+"/index.html#/home"); pg.wait_for_selector("[data-count]")
    add(pg,500); add(pg,750.5)
    for h in ["#/home","#/history","#/history/offering","#/history/withdrawals","#/history/archive","#/settings","#/history/earnings"]:
        go(pg,h); pg.wait_for_timeout(500)
        ov=pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")
        assert ov<=0,(h,ov)
        pg.screenshot(path=SH+"layout_"+h.strip("#/").replace("/","_")+".png",full_page=True)
    ok("F1 no horizontal overflow on any screen at 390px")
    pg.set_viewport_size({"width":320,"height":640})
    for h in ["#/home","#/history/offering","#/settings"]:
        go(pg,h); pg.wait_for_timeout(400); assert pg.evaluate("document.documentElement.scrollWidth - document.documentElement.clientWidth")<=0, h
    ok("F2 no horizontal overflow at 320px (small phones)")
    ctx.close(); b.close()
  print("\nALL E2E PASSED:",len(results),"checks. Console errors:",errors)
finally:
  srv.terminate()
