import asyncio, sys, os, time, json
from playwright.async_api import async_playwright

BASE = "https://aetheria-online.vercel.app/"
OUT = "/workspace/downloads/2026-12-21-mmorpg"
os.makedirs(OUT, exist_ok=True)

async def wait_for(page, expr, timeout=30000, interval=400):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        try:
            if await page.evaluate(expr): return True
        except Exception:
            pass
        await page.wait_for_timeout(interval)
    return False

async def shot(page, path):
    for attempt in range(4):
        try:
            await page.wait_for_timeout(250)
            await page.screenshot(path=path, timeout=20000)
            return True
        except Exception as e:
            print("   (screenshot retry", attempt + 1, str(e)[:60], ")", flush=True)
            await page.wait_for_timeout(900)
    return False

async def main():
    R = {"pass": [], "fail": []}
    def check(label, cond, extra=""):
        (R["pass"] if cond else R["fail"]).append(label)
        print(("PASS " if cond else "FAIL ") + label + (f" :: {extra}" if extra else ""), flush=True)
    logs, bad = [], []
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--disable-gpu-watchdog"])
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            user_agent="Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36")
        M = await ctx.new_page()
        M.on("console", lambda m: logs.append(f"[M:{m.type}] {m.text[:240]}") if m.type == "error" else None)
        M.on("pageerror", lambda e: logs.append(f"[M:pageerror] {e}"))
        M.on("response", lambda r: bad.append((r.status, r.url[:120])) if r.status >= 400 else None)
        await M.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=90000)
        await M.wait_for_timeout(3500)
        check("mobile (390x844) live site loads with WebGL", await M.evaluate("(()=>{const c=document.getElementById('scene'); const gl=c.getContext('webgl2')||c.getContext('webgl'); return !!gl})()"))
        check("mobile touch layout active", await M.evaluate("document.body.classList.contains('touch')"))
        await wait_for(M, "window.__A && window.__A.net.channel.openCount > 0", 15000)
        check("mobile realtime relay connected", await M.evaluate("window.__A.net.channel.openCount") > 0, f"relays={await M.evaluate('window.__A.net.channel.openCount')}")
        check("mobile start screen fully visible (start button in viewport)", await M.evaluate("(()=>{const r=document.getElementById('btnStart').getBoundingClientRect(); return r.top>=0 && r.bottom<=innerHeight && r.width>100})()"))
        await shot(M, f"{OUT}/09-mobile-start.png")
        await M.locator('.class-card[data-cls="mage"]').tap()
        await M.locator('#nameInput').fill("별빛마도사")
        await M.locator('#btnStart').tap()
        await wait_for(M, "window.__A && window.__A.started")
        await M.wait_for_timeout(1800)
        check("mobile starts game (mage)", await M.evaluate("window.__A.self.cls") == "mage")
        boxes = await M.evaluate("""() => {
          const ids = ['playerFrame','questTracker','minimapWrap','topBtns','chatWrap','btnChatToggle','joystick','skillBar'];
          const out = {};
          for (const id of ids) { const el = document.getElementById(id); const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); out[id] = (cs.display==='none'||r.width===0) ? null : [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
          return out;
        }""")
        def ov(a, b): return bool(a and b) and not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])
        names = list(boxes.keys()); overlaps = []
        for i in range(len(names)):
            for j in range(i+1, len(names)):
                if ov(boxes[names[i]], boxes[names[j]]): overlaps.append((names[i], names[j]))
        inview = all(v is None or (v[0] >= 0 and v[1] >= 0 and v[2] <= 390 and v[3] <= 844) for v in boxes.values())
        check("mobile HUD (390x844) has no overlapping / off-screen panels", len(overlaps) == 0 and inview, str(overlaps) + " " + json.dumps(boxes))
        jb = await M.locator("#joystick").bounding_box()
        cx, cy = jb["x"] + jb["width"]/2, jb["y"] + jb["height"]/2
        p0 = await M.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        await M.mouse.move(cx, cy); await M.mouse.down(); await M.mouse.move(cx, cy - 40, steps=4)
        await M.wait_for_timeout(1600); await M.mouse.up()
        p1 = await M.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        check("mobile virtual joystick moves player", abs(p1["z"] - p0["z"]) > 1.0 or abs(p1["x"] - p0["x"]) > 1.0, f"{p0}->{p1}")
        await M.locator('#skillGroup .skill-btn[data-idx="1"]').tap()
        await M.wait_for_timeout(600)
        cd1 = await M.evaluate("window.__A.self.cds[1] - window.__A.time")
        check("mobile skill button casts (meteor on cooldown)", cd1 > 0, f"remain={cd1:.2f}")
        # camera drag on canvas
        cy0 = await M.evaluate("window.__A.camYaw()")
        await M.mouse.move(300, 300); await M.mouse.down(); await M.mouse.move(220, 300, steps=5); await M.mouse.up()
        await M.wait_for_timeout(200)
        cy1 = await M.evaluate("window.__A.camYaw()")
        check("mobile camera drag rotates view", abs(cy1 - cy0) > 0.05, f"{cy0:.2f}->{cy1:.2f}")
        # plains combat
        mms = await M.evaluate("window.__A.monsters()")
        msl = [m for m in mms if m["type"] == "goblin"][0]
        await M.evaluate(f"window.__A.teleport({msl['x']+2.5}, {msl['z']+2.5}); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.atan2({msl['x']}-({msl['x']}+2.5), {msl['z']}-({msl['z']}+2.5)))")
        await M.wait_for_timeout(1200)
        await M.locator('#skillGroup .skill-btn[data-idx="0"]').tap()
        await M.wait_for_timeout(350)
        await M.locator('#skillGroup .skill-btn[data-idx="0"]').tap()
        await M.wait_for_timeout(700)
        mhp = await M.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % msl["id"])
        check("mobile combat damages monster", mhp < msl["hp"], f"goblin hp {msl['hp']} -> {mhp}")
        await shot(M, f"{OUT}/10-mobile-combat.png")
        await M.evaluate("window.__A.teleport(0, 15.5); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI)")
        await M.wait_for_timeout(1400)
        await M.locator('#skillGroup .skill-btn[data-idx="0"]').tap(); await M.wait_for_timeout(400)
        await shot(M, f"{OUT}/11-mobile-town.png")
        await M.locator('#btnBag').tap(); await M.wait_for_timeout(500)
        check("mobile inventory modal opens", await M.locator("#modal").is_visible())
        await M.locator('#modalBody button[data-enhance="weapon"]').tap(); await M.wait_for_timeout(400)
        check("mobile enhancement works in modal", await M.evaluate("window.__A.self.equip.weapon") >= 0 and await M.evaluate("window.__A.self.gold") < 150)
        await shot(M, f"{OUT}/12-mobile-inventory.png")
        await M.locator('#modalClose').tap(); await M.wait_for_timeout(300)
        check("no console/page errors on mobile", len(logs) == 0, str(logs[:6]))
        check("no 4xx/5xx network responses on mobile", len(bad) == 0, str(bad[:6]))
        print("FPS mobile:", await M.evaluate("window.__A.fps"))
        print("SUMMARY pass=%d fail=%d" % (len(R["pass"]), len(R["fail"])))
        if R["fail"]: print("FAILED:", R["fail"])
        await browser.close()

asyncio.run(main())
