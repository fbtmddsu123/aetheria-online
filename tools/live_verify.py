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

def attach(page, name, state):
    page.on("console", lambda m: state["logs"].append(f"[{name}:{m.type}] {m.text[:240]}") if m.type == "error" else None)
    page.on("pageerror", lambda e: state["logs"].append(f"[{name}:pageerror] {e}"))
    page.on("response", lambda r: state["bad"].append((name, r.status, r.url[:120])) if r.status >= 400 else None)

async def main():
    R = {"pass": [], "fail": []}
    def check(label, cond, extra=""):
        (R["pass"] if cond else R["fail"]).append(label)
        print(("PASS " if cond else "FAIL ") + label + (f" :: {extra}" if extra else ""), flush=True)

    async with async_playwright() as p:
        ARGS = ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--disable-gpu-watchdog"]
        browser = await p.chromium.launch(args=ARGS)
        stA, stB, stM = {"logs": [], "bad": []}, {"logs": [], "bad": []}, {"logs": [], "bad": []}

        # ================= A: desktop (own browser process) =================
        ctxA = await browser.new_context(viewport={"width": 1360, "height": 850}, device_scale_factor=1)
        A = await ctxA.new_page(); attach(A, "A", stA)
        await A.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=90000)
        await A.wait_for_timeout(3500)
        check("A live site loads with WebGL", await A.evaluate("(()=>{const c=document.getElementById('scene'); const gl=c.getContext('webgl2')||c.getContext('webgl'); return !!gl})()"))
        await wait_for(A, "window.__A && window.__A.net.channel.openCount > 0", 15000)
        check("A realtime relay connected", await A.evaluate("window.__A.net.channel.openCount") > 0, f"relays={await A.evaluate('window.__A.net.channel.openCount')}")
        await shot(A, f"{OUT}/01-start-class-select.png")
        await A.locator('.class-card[data-cls="blade"]').click()
        await A.locator('#nameInput').fill("달빛기사")
        await A.locator('#btnStart').click()
        await wait_for(A, "window.__A && window.__A.started")
        await A.wait_for_timeout(1800)
        check("A starts game (blade)", await A.evaluate("window.__A.self.cls") == "blade")
        # dummy attack in town
        await A.evaluate("window.__A.teleport(0, 14.8); window.__A.setYaw(Math.PI)")
        await A.wait_for_timeout(500)
        for i in range(3):
            await A.keyboard.press("Digit1"); await A.wait_for_timeout(380)
        await A.wait_for_timeout(500)
        dmg = await A.evaluate("window.__A.monsters().filter(m=>m.type==='dummy').reduce((a,m)=>a+(m.maxHp-m.hp),0)")
        check("A damages training dummy (3-hit combo)", dmg > 0, f"dummy damage={dmg}")
        await shot(A, f"{OUT}/02-sanctuary-town.png")
        # plains combat
        ms = await A.evaluate("window.__A.monsters()")
        slime = [m for m in ms if m["type"] == "slime"][0]
        await A.evaluate(f"window.__A.teleport({slime['x']+1.8}, {slime['z']+1.8})")
        await A.wait_for_timeout(900)
        await A.evaluate("window.__A.setYaw(Math.atan2(%f - window.__A.self.x, %f - window.__A.self.z))" % (slime["x"], slime["z"]))
        await A.keyboard.press("Digit3"); await A.wait_for_timeout(500)
        await A.keyboard.press("Digit1"); await A.wait_for_timeout(450)
        await shot(A, f"{OUT}/03-emerald-plains-combat.png")
        hp_now = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % slime["id"])
        check("A plains combat hits slime", hp_now < slime["hp"], f"hp {slime['hp']} -> {hp_now}")
        # ruins
        golem = [m for m in ms if m["type"] == "golem"][0]
        await A.evaluate(f"window.__A.teleport({golem['x']+5}, {golem['z']+5}); window.__A.setCamYaw(Math.PI*0.75); window.__A.setYaw(Math.atan2({golem['x']}-({golem['x']}+5), {golem['z']}-({golem['z']}+5)))")
        await A.wait_for_timeout(1700)
        await shot(A, f"{OUT}/04-ancient-ruins.png")
        check("A enters ruins zone", await A.evaluate("window.__A.state.zoneIdx") == 2, f"zone={await A.evaluate('window.__A.state.zoneIdx')}")

        # ================= solo boss hero shots (single WebGL context) =================
        await A.evaluate("window.__A.teleport(0, 61); window.__A.setCamYaw(0); window.__A.setYaw(0); window.__A.setHp(1)")
        await wait_for(A, "window.__A.openBoss() && window.__A.openBoss().boss && window.__A.openBoss().boss.aggro", 15000)
        check("solo boss wakes up in the caldera arena", await A.evaluate("window.__A.openBoss().boss.aggro") == True)
        bo = None
        for i in range(24):
            await A.wait_for_timeout(600)
            bo = await A.evaluate("(()=>{const b=window.__A.openBoss(); return b && b.boss ? {pat:b.boss.patternIdx, cast:b.boss.casting, hp:b.hp, max:b.maxHp} : null})()")
            if bo and bo["pat"] and bo["cast"] and bo["cast"].get("kind") == "pattern": break
        check("solo boss uses telegraphed patterns (nova/breath/meteor)", bool(bo and bo["pat"]), str(bo))
        await shot(A, f"{OUT}/06-boss-ignis.png")
        await A.evaluate("window.__A.setHp(1); window.__A.damageBoss(2400)")
        await A.wait_for_timeout(1800)
        bo2 = await A.evaluate("(()=>{const b=window.__A.openBoss(); return b && b.boss ? {hp:b.hp, max:b.maxHp, enr:b.boss.enraged} : null})()")
        check("solo boss enrages below 50% HP", bool(bo2 and bo2["enr"]), str(bo2))
        await shot(A, f"{OUT}/08-boss-enraged.png")
        await A.evaluate("window.__A.teleport(0, 9); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI); window.__A.setHp(1)")
        await A.wait_for_timeout(4500)

        # ================= B: second player (own browser process) =================
        browserB = await p.chromium.launch(args=ARGS)
        ctxB = await browserB.new_context(viewport={"width": 1024, "height": 640}, device_scale_factor=1)
        B = await ctxB.new_page(); attach(B, "B", stB)
        await B.goto(BASE + "?t=" + str(int(time.time()) + 7), wait_until="load", timeout=90000)
        await B.wait_for_timeout(3000)
        await B.locator('.class-card[data-cls="ranger"]').click()
        await B.locator('#nameInput').fill("별빛궁수")
        await B.locator('#btnStart').click()
        await wait_for(B, "window.__A && window.__A.started")
        ok1 = await wait_for(A, "window.__A.peers().length >= 1", 35000)
        ok2 = await wait_for(B, "window.__A.peers().length >= 1", 35000)
        check("two players discover each other over the relay", ok1 and ok2, f"A sees {await A.evaluate('window.__A.peers().map(p=>p.name)')} / B sees {await B.evaluate('window.__A.peers().map(p=>p.name)')}")
        check("host election: first player is host", await A.evaluate("window.__A.hostId() === window.__A.myId()") and not await B.evaluate("window.__A.hostId() === window.__A.myId()"))
        await A.keyboard.down("KeyW"); await A.wait_for_timeout(1500); await A.keyboard.up("KeyW")
        await A.wait_for_timeout(1200)
        ap = await A.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        bsees = await B.evaluate("window.__A.peers()[0]")
        check("A movement syncs to B", abs(bsees["tx"] - ap["x"]) < 0.6 and abs(bsees["tz"] - ap["z"]) < 0.6, f"A={ap} B sees={bsees['tx'], bsees['tz']}")
        await A.keyboard.press("Enter"); await A.wait_for_timeout(250)
        await A.keyboard.type("안녕! 보스 잡으러 가자"); await A.keyboard.press("Enter")
        c1 = await wait_for(B, "document.getElementById('chatLog').innerText.includes('보스 잡으러 가자')", 10000)
        await B.keyboard.press("Enter"); await B.wait_for_timeout(250)
        await B.keyboard.type("좋아 같이 가자"); await B.keyboard.press("Enter")
        c2 = await wait_for(A, "document.getElementById('chatLog').innerText.includes('좋아 같이 가자')", 10000)
        check("realtime chat A->B", c1)
        check("realtime chat B->A", c2)
        ms = await A.evaluate("window.__A.monsters()")
        slime2 = [m for m in ms if m["type"] == "slime"][3]
        await A.evaluate(f"window.__A.teleport({slime2['x']+1.8}, {slime2['z']+1.8}); window.__A.setYaw(Math.atan2({slime2['x']}-({slime2['x']}+1.8), {slime2['z']}-({slime2['z']}+1.8)))")
        await B.evaluate(f"window.__A.teleport({slime2['x']-3}, {slime2['z']+3})")
        await A.wait_for_timeout(1200)
        fxB0 = await B.evaluate("window.__A.fxCount")
        await A.keyboard.press("Digit3")
        await A.wait_for_timeout(1300)
        fxB1 = await B.evaluate("window.__A.fxCount")
        check("A skill FX appears on B", fxB1 > fxB0, f"B fx {fxB0}->{fxB1}")
        await B.wait_for_timeout(700)
        hpB = await B.evaluate("window.__A.state.monsters.find(m=>m.id==%d).hp" % slime2["id"])
        check("monster HP damage syncs A->B", hpB < slime2["hp"], f"slime hp on B={hpB}/{slime2['hp']}")
        await A.evaluate("window.__A.teleport(0, 12)")
        slime3 = [m for m in ms if m["type"] == "slime"][5]
        await B.evaluate(f"window.__A.teleport({slime3['x']+1.5}, {slime3['z']+1.5}); window.__A.setYaw(Math.atan2({slime3['x']}-({slime3['x']}+1.5), {slime3['z']}-({slime3['z']}+1.5)))")
        await B.wait_for_timeout(900)
        goldB0 = await B.evaluate("window.__A.self.gold"); qB0 = await B.evaluate("window.__A.self.questProgress")
        for i in range(14):
            dead = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).dead" % slime3["id"])
            if dead: break
            await B.evaluate("window.__A.setYaw(Math.atan2(window.__A.state.monsters.find(m=>m.id==%d).x - window.__A.self.x, window.__A.state.monsters.find(m=>m.id==%d).z - window.__A.self.z))" % (slime3["id"], slime3["id"]))
            await B.keyboard.press("Digit1"); await B.wait_for_timeout(350)
        await B.wait_for_timeout(900)
        goldB1 = await B.evaluate("window.__A.self.gold"); qB1 = await B.evaluate("window.__A.self.questProgress")
        deadA = await A.evaluate("window.__A.state.monsters.find(m=>m.id==%d).dead" % slime3["id"])
        check("non-host kill syncs to host (slime dead on A)", deadA)
        check("non-host killer gets gold/quest reward", goldB1 > goldB0 and qB1 > qB0, f"B gold {goldB0}->{goldB1}, quest {qB0}->{qB1}")
        await A.evaluate("window.__A.teleport(0, 7); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI)")
        await B.evaluate("window.__A.teleport(1.6, 9.5); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI)")
        await A.wait_for_timeout(1800)
        await shot(A, f"{OUT}/05-two-players-town.png")

        # ================= boss sync test: A + B =================
        await A.evaluate("window.__A.teleport(0, 61); window.__A.setCamYaw(0); window.__A.setYaw(0); window.__A.setHp(1)")
        await B.evaluate("window.__A.teleport(3.5, 64); window.__A.setCamYaw(0); window.__A.setYaw(0); window.__A.setHp(1)")
        await A.wait_for_timeout(1500)
        okAggro = await wait_for(A, "window.__A.openBoss() && window.__A.openBoss().boss && window.__A.openBoss().boss.aggro", 15000)
        check("boss wakes up when players enter caldera arena", okAggro)
        gotPattern = False; bo = None
        for i in range(24):
            await A.wait_for_timeout(600)
            bo = await A.evaluate("(()=>{const b=window.__A.openBoss(); return b && b.boss ? {pat:b.boss.patternIdx, cast:b.boss.casting, hp:b.hp, max:b.maxHp, st:b.state} : null})()")
            if bo and bo["pat"] and bo["cast"] and bo["cast"].get("kind") == "pattern":
                gotPattern = True; break
        check("boss uses telegraphed patterns (nova/breath/meteor)", gotPattern, f"info={bo}")
        hpA = (await A.evaluate("window.__A.openBoss()"))["hp"]
        hpB = (await B.evaluate("window.__A.openBoss()"))["hp"]
        maxB = (await B.evaluate("window.__A.openBoss()"))["maxHp"]
        check("boss HP bar shared & synchronized", await A.locator("#bossBar").is_visible() and await B.locator("#bossBar").is_visible() and abs(hpA - hpB) <= 1, f"A={hpA} B={hpB} max={maxB}")
        await shot(B, f"{OUT}/07-boss-player2-view.png")
        fxB = await B.evaluate("window.__A.fxCount")
        check("boss telegraphs/VFX visible to other player", fxB > 0, f"B fx={fxB}")
        await A.keyboard.press("ShiftLeft"); await A.wait_for_timeout(60)
        h0 = await A.evaluate("window.__A.self.hp")
        await A.evaluate("window.__A.hurtSelf(120,'boss')")
        h1 = await A.evaluate("window.__A.self.hp")
        check("dodge grants brief invulnerability vs boss damage", h0 == h1, f"hp {h0}->{h1}")
        await A.evaluate("window.__A.setHp(1); window.__A.damageBoss(4400)")
        await A.wait_for_timeout(1700)
        enr = await A.evaluate("window.__A.openBoss().boss.enraged")
        bhp = await B.evaluate("window.__A.openBoss().hp")
        phaseTxt = await B.locator("#bbPhase").inner_text()
        check("boss enrages below 50% HP and enrage state syncs", bool(enr) and bhp < maxB * 0.52 and ("격노" in phaseTxt or "광폭" in phaseTxt), f"enraged={enr} B sees hp={bhp}/{maxB} phase='{phaseTxt}'")
        gA0 = await A.evaluate("window.__A.self.gold"); gB0 = await B.evaluate("window.__A.self.gold")
        await A.evaluate("window.__A.damageBoss(9000)")
        await A.wait_for_timeout(1600)
        gA1 = await A.evaluate("window.__A.self.gold"); gB1 = await B.evaluate("window.__A.self.gold")
        deadBossA = await A.evaluate("window.__A.state.monsters.find(m=>m.def.isBoss).dead")
        check("boss death syncs to both players", bool(deadBossA) and await B.evaluate("window.__A.state.monsters.find(m=>m.def.isBoss).dead"))
        check("boss rewards both players", gA1 > gA0 and gB1 > gB0, f"A {gA0}->{gA1}, B {gB0}->{gB1}")
        check("boss bar hides after kill", await A.evaluate("document.getElementById('bossBar').classList.contains('hidden')"))

        try: await ctxB.close(); await browserB.close()
        except Exception: pass
        await A.wait_for_timeout(13000)
        await A.set_viewport_size({"width": 640, "height": 420})
        await A.evaluate("window.__A.teleport(4, 8); window.__A.setCamYaw(Math.PI*0.8); window.__A.setYaw(Math.PI)")
        await A.wait_for_timeout(800)

        # ================= M: mobile 390x844 (2 WebGL contexts: A + M) =================
        browserM = await p.chromium.launch(args=ARGS + ["--disable-gpu-watchdog"])
        ctxM = await browserM.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            user_agent="Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36")
        M = await ctxM.new_page(); attach(M, "M", stM)
        await M.goto(BASE + "?t=" + str(int(time.time()) + 13), wait_until="load", timeout=90000)
        await M.wait_for_timeout(3500)
        await shot(M, f"{OUT}/09-mobile-start.png")
        await M.locator('.class-card[data-cls="mage"]').tap()
        await M.locator('#nameInput').fill("별빛마도사")
        await M.locator('#btnStart').tap()
        await wait_for(M, "window.__A && window.__A.started")
        await M.wait_for_timeout(1800)
        joined = await wait_for(M, "window.__A.peers().length >= 1", 30000)
        check("mobile joins the same world (sees desktop player)", joined and (await M.evaluate("window.__A.peers()[0].name")) == "달빛기사", f"peers={await M.evaluate('window.__A.peers().map(p=>p.name)')}")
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
        check("mobile HUD (390x844) has no overlapping panels", len(overlaps) == 0, str(overlaps) + " " + json.dumps(boxes))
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
        mms = await M.evaluate("window.__A.monsters()")
        msl = [m for m in mms if m["type"] == "goblin"][0]
        await M.evaluate(f"window.__A.teleport({msl['x']+2.5}, {msl['z']+2.5}); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.atan2({msl['x']}-({msl['x']}+2.5), {msl['z']}-({msl['z']}+2.5)))")
        await M.wait_for_timeout(1200)
        await M.locator('#skillGroup .skill-btn[data-idx="0"]').tap()
        await M.wait_for_timeout(350)
        await M.locator('#skillGroup .skill-btn[data-idx="0"]').tap()
        await M.wait_for_timeout(700)
        await shot(M, f"{OUT}/10-mobile-combat.png")
        await M.evaluate("window.__A.teleport(0, 15.5); window.__A.setCamYaw(Math.PI); window.__A.setYaw(Math.PI)")
        await M.wait_for_timeout(1400)
        await shot(M, f"{OUT}/11-mobile-town.png")
        await M.locator('#btnBag').tap(); await M.wait_for_timeout(500)
        check("mobile inventory modal opens", await M.locator("#modal").is_visible())
        await shot(M, f"{OUT}/12-mobile-inventory.png")
        await M.locator('#modalClose').tap()

        allLogs = stA["logs"] + stB["logs"] + stM["logs"]
        allBad = stA["bad"] + stB["bad"] + stM["bad"]
        check("no console/page errors on any client", len(allLogs) == 0, str(allLogs[:6]))
        check("no 4xx/5xx network responses", len(allBad) == 0, str(allBad[:6]))
        print("FPS: A", await A.evaluate("window.__A.fps"), "M", await M.evaluate("window.__A.fps"))
        print("SUMMARY pass=%d fail=%d" % (len(R["pass"]), len(R["fail"])))
        if R["fail"]: print("FAILED:", R["fail"])
        await browser.close()
        try: await browserM.close()
        except Exception: pass

asyncio.run(main())
