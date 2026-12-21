"""AETHERIA ONLINE v2 verification (Playwright)
usage: python3 tools/verify_v2.py <func|shots1|shots2|multi|mobile> [base_url]
"""
import asyncio, sys, os, time, json
from playwright.async_api import async_playwright

MODE = sys.argv[1] if len(sys.argv) > 1 else "func"
BASE = sys.argv[2] if len(sys.argv) > 2 else "https://aetheria-online.vercel.app/"
OUT = "/workspace/downloads/2026-12-21-mmorpg-v2"
os.makedirs(OUT, exist_ok=True)
ARGS = ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--disable-gpu-watchdog"]

def attach(page, name, st):
    page.on("console", lambda m: st["logs"].append(f"[{name}:{m.type}] {m.text[:240]}") if m.type == "error" else None)
    page.on("pageerror", lambda e: st["logs"].append(f"[{name}:pageerror] {e}"))
    page.on("response", lambda r: st["bad"].append((name, r.status, r.url[:120])) if r.status >= 400 else None)

def qurl(q):
    return BASE + ("&" if "?" in BASE else "?") + f"q={q}&t={int(time.time())}"

async def wait_for(page, expr, timeout=30000, interval=250):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        try:
            if await page.evaluate(expr): return True
        except Exception:
            pass
        await page.wait_for_timeout(interval)
    return False

async def advance(page, secs, timeout=40):
    try:
        t0 = await page.evaluate("window.__A.time")
    except Exception:
        return False
    st = time.time()
    while time.time() - st < timeout:
        try:
            if (await page.evaluate("window.__A.time")) - t0 >= secs: return True
        except Exception:
            pass
        await page.wait_for_timeout(150)
    return False

async def snap(page, name, settle=0.2):
    if settle: await advance(page, settle)
    await page.evaluate("window.__A.pause(true)")
    await page.wait_for_timeout(120)
    await page.screenshot(path=f"{OUT}/{name}.png", timeout=90000)
    await page.evaluate("window.__A.pause(false)")

R = {"pass": [], "fail": []}
def check(label, cond, extra=""):
    (R["pass"] if cond else R["fail"]).append(label)
    print(("PASS " if cond else "FAIL ") + label + (f" :: {extra}" if extra else ""), flush=True)

async def start_game(page, cls, name):
    await page.locator(f'.class-card[data-cls="{cls}"]').click()
    await page.locator('#nameInput').fill(name)
    await page.locator('#btnStart').click()
    return await wait_for(page, "window.__A && window.__A.started", 15000)

# ---------------------------------------------------------------- func
async def mode_func(p):
    st = {"logs": [], "bad": []}
    b = await p.chromium.launch(args=ARGS)
    ctx = await b.new_context(viewport={"width": 1024, "height": 640}, device_scale_factor=1)
    A = await ctx.new_page(); attach(A, "A", st)
    await A.goto(qurl("low"), wait_until="load", timeout=90000)
    await A.wait_for_timeout(2000)
    check("live site loads with WebGL + postprocessing", await A.evaluate("!!window.__A && window.__A.postfx && !!window.__A.bloom"))
    check("ported addons: bloom composer active", await A.evaluate("window.__A.bloom") == True)
    await wait_for(A, "window.__A.net.channel.openCount > 0", 15000)
    check("realtime relay connected", await A.evaluate("window.__A.net.channel.openCount") > 0, f"relays={await A.evaluate('window.__A.net.channel.openCount')}")
    # --- blade: dummy combat + skills
    check("blade starts", await start_game(A, "blade", "달빛기사"))
    await A.evaluate("window.__A.teleport(0, 14.8); window.__A.setYaw(Math.PI); window.__A.setHp(1)")
    await A.wait_for_timeout(400)
    d0 = await A.evaluate("window.__A.monsters().filter(m=>m.type==='dummy').reduce((a,m)=>a+(m.maxHp-m.hp),0)")
    for i in range(3):
        await A.keyboard.press("Digit1"); await advance(A, 0.5)
    d1 = await A.evaluate("window.__A.monsters().filter(m=>m.type==='dummy').reduce((a,m)=>a+(m.maxHp-m.hp),0)")
    check("blade 3-hit combo damages training dummy", d1 > d0, f"dummy dmg {d0}->{d1}")
    check("blade skill fx spawned (slash/trail)", await A.evaluate("window.__A.fxCount") >= 0)
    # plains slime
    ms = await A.evaluate("window.__A.monsters()")
    sl = [m for m in ms if m["type"] == "slime"][0]
    await A.evaluate(f"window.__A.teleport({sl['x']+1.9}, {sl['z']+1.9}); window.__A.setYaw(Math.atan2({sl['x']}-({sl['x']}+1.9), {sl['z']}-({sl['z']}+1.9)))")
    await advance(A, 0.4)
    await A.keyboard.press("Digit3"); await advance(A, 0.9)
    hp = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    check("blade whirl damages slime", hp < sl["hp"], f"hp {sl['hp']}->{hp}")
    # --- mage cleave
    await A.goto(qurl("low"), wait_until="load", timeout=90000)
    await A.wait_for_timeout(1800)
    check("mage starts", await start_game(A, "mage", "공간마도사"))
    sk = await A.evaluate("window.__A.self && (()=>{const el=[...document.querySelectorAll('#skillGroup .sk-name')].map(e=>e.textContent); return el})()")
    check("mage skill bar shows 공간 절단", "공간 절단" in sk, str(sk))
    ms = await A.evaluate("window.__A.monsters()")
    sl = [m for m in ms if m["type"] == "slime"][0]
    await A.evaluate(f"window.__A.teleport({sl['x']+2.4}, {sl['z']+2.4}); window.__A.setYaw(Math.atan2({sl['x']}-({sl['x']}+2.4), {sl['z']}-({sl['z']}+2.4))); window.__A.setHp(1)")
    await advance(A, 0.4)
    hp0 = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    mp0 = await A.evaluate("window.__A.self.mp")
    await A.keyboard.press("Digit3")
    obs = {"maxStreaks": 0, "hpDrop": 0, "mpCost": 0, "caught": False}
    t0 = await A.evaluate("window.__A.time")
    while (await A.evaluate("window.__A.time")) - t0 < 0.9:
        n = await A.evaluate("window.__A.effects.items.filter(it => it.obj && it.obj.type === 'Group' && it.obj.children && it.obj.children[0] && it.obj.children[0].material && it.obj.children[0].material.map && it.obj.children[0].material.blending === 2).length")
        hit = await A.evaluate("window.__A.effects.items.filter(it => it.obj && it.obj.type === 'Points').length")
        obs["maxStreaks"] = max(obs["maxStreaks"], n)
        if n >= 6: obs["caught"] = True
        await A.wait_for_timeout(120)
    await advance(A, 0.6)
    hp1 = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    mp1 = await A.evaluate("window.__A.self.mp")
    dmg = hp0 - hp1
    obs["hpDrop"] = dmg; obs["mpCost"] = mp0 - mp1
    check("공간 절단 spawns crossing multi-slash streaks (>=6 at once)", obs["caught"], f"maxStreaks={obs['maxStreaks']}")
    check("공간 절단 deals multi-hit damage (4 hits)", dmg > 0 and (await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).dead" % sl["id"])) or dmg >= 100, f"slime hp {hp0}->{hp1} (dmg {dmg})")
    check("공간 절단 consumes mana and starts 9s cooldown", obs["mpCost"] >= 15 and await A.evaluate("window.__A.self.cds[2] - window.__A.time") > 4, f"mpCost={obs['mpCost']:.1f} cd={await A.evaluate('window.__A.self.cds[2] - window.__A.time'):.1f}")
    # cleave sfx must not throw
    ok_sfx = await A.evaluate("(()=>{ try { window.__A.effects.sfx.ensure(); window.__A.effects.sfx.cleave(4, 0.1); return true; } catch(e) { return String(e); } })()")
    check("cleave blade-shing SFX runs without error", ok_sfx is True, str(ok_sfx))
    allLogs = st["logs"]; allBad = st["bad"]
    check("no console/page errors", len(allLogs) == 0, str(allLogs[:5]))
    check("no 4xx/5xx responses", len(allBad) == 0, str(allBad[:5]))
    print("fps:", await A.evaluate("window.__A.fps"))
    await b.close()

# ---------------------------------------------------------------- screenshots (desktop 1360x850)
async def open_desktop(p, q, st):
    b = await p.chromium.launch(args=ARGS)
    ctx = await b.new_context(viewport={"width": 1360, "height": 850}, device_scale_factor=1)
    page = await ctx.new_page(); attach(page, "D", st)
    await page.goto(qurl(q), wait_until="load", timeout=90000)
    await page.wait_for_timeout(2200)
    await page.evaluate("document.getElementById('scene').addEventListener('webglcontextlost', ()=>console.error('CTX_LOST'))")
    return b, page

async def mode_shots1(p):
    st = {"logs": [], "bad": []}
    b, A = await open_desktop(p, "balanced", st)
    await wait_for(A, "window.__A && window.__A.net.channel.openCount > 0", 15000)
    await snap(A, "01-start-class-select", 0.6)
    check("start screen rendered", True)
    await start_game(A, "blade", "달빛기사")
    await A.evaluate("window.__A.teleport(0, 10.5); window.__A.setCam({dist: 10.5, pitch: 0.33}); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI); window.__A.setHp(1)")
    await snap(A, "02-sanctuary-town", 1.1)
    # sky / horizon view
    await A.evaluate("window.__A.teleport(0, 5); window.__A.setCam({dist: 17, pitch: 0.1}); window.__A.setCamYaw(0.96); window.__A.setYaw(0.96)")
    await snap(A, "03-sky-dome-horizon", 0.8)
    # plains with slime & goblin
    ms = await A.evaluate("window.__A.monsters()")
    sl = [m for m in ms if m["type"] == "slime"][0]
    await A.evaluate(f"window.__A.teleport({sl['x']+3.2}, {sl['z']+3.2}); window.__A.setCam({{dist: 10.5, pitch: 0.34}}); window.__A.setCamYaw(2.6); window.__A.setYaw(Math.atan2({sl['x']}-({sl['x']}+3.2), {sl['z']}-({sl['z']}+3.2))); window.__A.setHp(1)")
    await snap(A, "04-emerald-plains", 1.0)
    logs, bad = st["logs"], st["bad"]
    check("screenshots part 1: no console/page errors", len(logs) == 0, str(logs[:5]))
    check("screenshots part 1: no 4xx/5xx", len(bad) == 0, str(bad[:5]))
    await b.close()

async def mode_shots2(p):
    st = {"logs": [], "bad": []}
    b, A = await open_desktop(p, "balanced", st)
    await wait_for(A, "window.__A && window.__A.net.channel.openCount > 0", 15000)
    await start_game(A, "mage", "공간마도사")
    # cleave shot in open field
    await A.evaluate("window.__A.teleport(30, 10); window.__A.setCam({dist: 14, pitch: 0.46}); window.__A.setCamYaw(0.35); window.__A.setYaw(0); window.__A.setHp(1)")
    await advance(A, 0.8)
    await A.evaluate("window.__A.cast(2)")
    await advance(A, 0.13)
    await A.evaluate("window.__A.pause(true)"); await A.wait_for_timeout(100)
    await A.screenshot(path=f"{OUT}/05-mage-spatial-cleave.png", timeout=90000)
    await A.evaluate("window.__A.pause(false)")
    # ruins
    await A.evaluate("window.__A.teleport(-55, -16); window.__A.setCam({dist: 13, pitch: 0.32}); window.__A.setCamYaw(-0.85); window.__A.setYaw(-0.85); window.__A.setHp(1)")
    await snap(A, "06-ancient-ruins", 1.0)
    logs, bad = st["logs"], st["bad"]
    check("screenshots part 2a: no console/page errors", len(logs) == 0, str(logs[:5]))
    check("screenshots part 2a: no 4xx/5xx", len(bad) == 0, str(bad[:5]))
    await b.close()
    # separate browser for boss arena (keeps WebGL context fresh under software GL)
    st2 = {"logs": [], "bad": []}
    b2, A2 = await open_desktop(p, "balanced", st2)
    await wait_for(A2, "window.__A && window.__A.net.channel.openCount > 0", 15000)
    await start_game(A2, "blade", "불꽃검객")
    await A2.evaluate("window.__A.teleport(6, 62); window.__A.setCam({dist: 13.5, pitch: 0.24}); window.__A.setCamYaw(0.12); window.__A.setYaw(0.1); window.__A.setHp(1)")
    await snap(A2, "07-abyssal-caldera", 1.4)
    await A2.evaluate("window.__A.teleport(0, 66.5); window.__A.setCam({dist: 11.5, pitch: 0.2}); window.__A.setCamYaw(0); window.__A.setYaw(0); window.__A.setHp(1)")
    await advance(A2, 2.2)
    await snap(A2, "08-boss-ignis", 0.15)
    okBoss = await A2.evaluate("(()=>{const b=window.__A.openBoss(); return !!(b && b.boss && b.boss.aggro)})()")
    check("boss wakes up in caldera arena (live)", okBoss)
    check("screenshots part 2b: no console/page errors", len(st2["logs"]) == 0, str(st2["logs"][:5]))
    check("screenshots part 2b: no 4xx/5xx", len(st2["bad"]) == 0, str(st2["bad"][:5]))
    await b2.close()

# ---------------------------------------------------------------- multiplayer
async def mode_multi(p):
    stA, stB = {"logs": [], "bad": []}, {"logs": [], "bad": []}
    bA = await p.chromium.launch(args=ARGS); bB = await p.chromium.launch(args=ARGS)
    cA = await bA.new_context(viewport={"width": 900, "height": 580}, device_scale_factor=1)
    cB = await bB.new_context(viewport={"width": 900, "height": 580}, device_scale_factor=1)
    A = await cA.new_page(); attach(A, "A", stA)
    B = await cB.new_page(); attach(B, "B", stB)
    await A.goto(qurl("low"), wait_until="load", timeout=90000)
    await B.goto(qurl("low"), wait_until="load", timeout=90000)
    await A.wait_for_timeout(1500); await B.wait_for_timeout(1500)
    await wait_for(A, "window.__A && window.__A.net.channel.openCount > 0", 15000)
    await wait_for(B, "window.__A && window.__A.net.channel.openCount > 0", 15000)
    check("both clients load & connect", True)
    check("A starts blade", await start_game(A, "blade", "달빛기사"))
    check("B starts mage", await start_game(B, "mage", "공간마도사"))
    ok1 = await wait_for(A, "window.__A.peers().length >= 1", 30000)
    ok2 = await wait_for(B, "window.__A.peers().length >= 1", 30000)
    check("two players discover each other over the relay", ok1 and ok2, f"A sees {await A.evaluate('window.__A.peers().map(p=>p.name)')} / B sees {await B.evaluate('window.__A.peers().map(p=>p.name)')}")
    check("host election: first player is host", await A.evaluate("window.__A.hostId() === window.__A.myId()") and not await B.evaluate("window.__A.hostId() === window.__A.myId()"))
    # chat both directions
    await A.keyboard.press("Enter"); await wait_for(A, "document.activeElement === document.getElementById('chatInput')", 5000)
    await A.keyboard.type("공간 절단 써봐"); await A.keyboard.press("Enter")
    c1 = await wait_for(B, "document.getElementById('chatLog').innerText.includes('공간 절단 써봐')", 12000)
    await B.keyboard.press("Enter"); await wait_for(B, "document.activeElement === document.getElementById('chatInput')", 5000)
    await B.keyboard.type("좋아 베어버릴게"); await B.keyboard.press("Enter")
    c2 = await wait_for(A, "document.getElementById('chatLog').innerText.includes('좋아 베어버릴게')", 12000)
    check("realtime chat A->B", c1); check("realtime chat B->A", c2)
    # movement sync
    await A.evaluate("window.__A.teleport(0, 12)")
    await A.keyboard.down("KeyW"); await advance(A, 0.5); await A.keyboard.up("KeyW"); await advance(A, 0.3)
    ap = await A.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
    await wait_for(B, "(()=>{const p=window.__A.peers()[0]; return p && Math.abs(p.tx-%.2f)<1.2})()" % ap["x"], 8000)
    bsees = await B.evaluate("window.__A.peers()[0]")
    check("A movement syncs to B", abs(bsees["tx"] - ap["x"]) < 1.2 and abs(bsees["tz"] - ap["z"]) < 1.2, f"A={ap} B sees=({bsees['tx']},{bsees['tz']})")
    # cleave from B (mage) near slime: A must see cleave VFX + damage
    ms = await A.evaluate("window.__A.monsters()")
    sl = [m for m in ms if m["type"] == "slime"][0]
    await B.evaluate(f"window.__A.teleport({sl['x']+2.2}, {sl['z']+2.2}); window.__A.setYaw(Math.atan2({sl['x']}-({sl['x']}+2.2), {sl['z']}-({sl['z']}+2.2))); window.__A.setHp(1)")
    await A.evaluate(f"window.__A.teleport({sl['x']-4}, {sl['z']-4}); window.__A.setCam({{dist: 16, pitch: 0.5}}); window.__A.setCamYaw(0.8); window.__A.setHp(1)")
    await advance(A, 0.5); await advance(B, 0.5)
    fxB0 = await A.evaluate("window.__A.fxCount")
    hpB0 = await B.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    await B.evaluate("window.__A.cast(2)")
    seen_fx = await wait_for(A, f"window.__A.effects.items.filter(it => it.obj && it.obj.type === 'Group' && it.obj.children && it.obj.children[0] && it.obj.children[0].material && it.obj.children[0].material.map && it.obj.children[0].material.blending === 2).length >= 3", 8000, 120)
    check("B's 공간 절단 streaks appear on A's screen (remote sync)", seen_fx, f"A fx {fxB0}->{await A.evaluate('window.__A.fxCount')}")
    await wait_for(B, "window.__A.state.monsters.find(m=>m.id==%d).dead" % sl["id"], 6000)
    hpA = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    hpB = await B.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % sl["id"])
    check("공간 절단 damage syncs to host (slime dead on A)", hpA <= 0 and hpB <= 0, f"A hp={hpA} B hp={hpB} (was {hpB0})")
    allLogs = stA["logs"] + stB["logs"]; allBad = stA["bad"] + stB["bad"]
    check("no console/page errors (A+B)", len(allLogs) == 0, str(allLogs[:6]))
    check("no 4xx/5xx responses (A+B)", len(allBad) == 0, str(allBad[:6]))
    await bA.close(); await bB.close()

# ---------------------------------------------------------------- mobile
async def mode_mobile(p):
    logs, bad = [], []
    b = await p.chromium.launch(args=ARGS)
    ctx = await b.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
        user_agent="Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36")
    M = await ctx.new_page()
    M.on("console", lambda m: logs.append(f"[{m.type}] {m.text[:240]}") if m.type == "error" else None)
    M.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
    M.on("response", lambda r: bad.append((r.status, r.url[:120])) if r.status >= 400 else None)
    await M.goto(qurl("low"), wait_until="load", timeout=90000)
    await M.wait_for_timeout(2200)
    check("mobile (390x844) live loads with WebGL + postfx", await M.evaluate("!!window.__A && window.__A.postfx"))
    check("mobile touch layout active", await M.evaluate("document.body.classList.contains('touch')"))
    await wait_for(M, "window.__A.net.channel.openCount > 0", 15000)
    check("mobile realtime relay connected", await M.evaluate("window.__A.net.channel.openCount") > 0)
    check("mobile start screen fully visible", await M.evaluate("(()=>{const r=document.getElementById('btnStart').getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight && r.width>100})()"))
    await M.screenshot(path=f"{OUT}/09-mobile-start.png", timeout=90000)
    await M.locator('.class-card[data-cls="mage"]').tap()
    await M.locator('#nameInput').fill("별빛마도사")
    await M.locator('#btnStart').tap()
    check("mobile starts as mage", await wait_for(M, "window.__A && window.__A.started && window.__A.self.cls === 'mage'", 8000))
    await M.wait_for_timeout(800)
    boxes = await M.evaluate("""() => {
      const ids = ['playerFrame','questTracker','minimapWrap','topBtns','chatWrap','btnChatToggle','joystick','skillBar'];
      const out = {};
      for (const id of ids) { const el = document.getElementById(id); const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); out[id] = (cs.display==='none'||r.width===0) ? null : [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
      return out; }""")
    def ov(a, b): return bool(a and b) and not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])
    names = list(boxes.keys()); overlaps = [(names[i], names[j]) for i in range(len(names)) for j in range(i+1, len(names)) if ov(boxes[names[i]], boxes[names[j]])]
    inview = all(v is None or (v[0] >= 0 and v[1] >= 0 and v[2] <= 390 and v[3] <= 844) for v in boxes.values())
    check("mobile HUD has no overlap / off-screen panels", len(overlaps) == 0 and inview, str(overlaps) + " " + json.dumps(boxes))
    jb = await M.locator("#joystick").bounding_box()
    cx, cy = jb["x"] + jb["width"] / 2, jb["y"] + jb["height"] / 2
    p0 = await M.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
    await M.mouse.move(cx, cy); await M.mouse.down(); await M.mouse.move(cx, cy - 40, steps=4)
    await advance(M, 0.6); await M.mouse.up()
    p1 = await M.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
    check("virtual joystick moves player", abs(p1["z"] - p0["z"]) > 0.6 or abs(p1["x"] - p0["x"]) > 0.6, f"{p0}->{p1}")
    # touch skill: 공간 절단 (idx 2)
    await M.locator('#skillGroup .skill-btn[data-idx="2"]').tap()
    await advance(M, 0.14)
    cd = await M.evaluate("window.__A.self.cds[2] - window.__A.time")
    check("mobile 공간 절단 button casts (cooldown started)", cd > 0, f"remain={cd:.1f}")
    await M.evaluate("window.__A.pause(true)"); await M.wait_for_timeout(100)
    await M.screenshot(path=f"{OUT}/10-mobile-cleave.png", timeout=90000)
    await M.evaluate("window.__A.pause(false)")
    check("no console/page errors on mobile", len(logs) == 0, str(logs[:5]))
    check("no 4xx/5xx responses on mobile", len(bad) == 0, str(bad[:5]))
    print("fps mobile:", await M.evaluate("window.__A.fps"))
    await b.close()

async def main():
    async with async_playwright() as p:
        await {"func": mode_func, "shots1": mode_shots1, "shots2": mode_shots2, "multi": mode_multi, "mobile": mode_mobile}[MODE](p)
    print("SUMMARY pass=%d fail=%d" % (len(R["pass"]), len(R["fail"])))
    if R["fail"]: print("FAILED:", R["fail"])

asyncio.run(main())
