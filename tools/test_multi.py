import asyncio, sys, os, time
from playwright.async_api import async_playwright

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = "/workspace/downloads/2026-12-21-mmorpg-local"
os.makedirs(OUT, exist_ok=True)

async def wait_for(page, expr, timeout=25000, interval=400):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        try:
            if await page.evaluate(expr): return True
        except Exception: pass
        await page.wait_for_timeout(interval)
    return False

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
        ctxA = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        ctxB = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        A = await ctxA.new_page(); B = await ctxB.new_page()
        logsA, logsB = [], []
        A.on("console", lambda m: logsA.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
        B.on("console", lambda m: logsB.append(f"[{m.type}] {m.text[:200]}") if m.type == "error" else None)
        A.on("pageerror", lambda e: logsA.append(f"[pageerror] {e}"))
        B.on("pageerror", lambda e: logsB.append(f"[pageerror] {e}"))
        q = "?t=" + str(int(time.time()))
        await A.goto(BASE + q, wait_until="load"); await A.wait_for_timeout(2500)
        await A.locator('.class-card[data-cls="blade"]').click()
        await A.locator('#nameInput').fill("달빛기사")
        await A.locator('#btnStart').click()
        await wait_for(A, "window.__A && window.__A.started")
        print("A started, id:", await A.evaluate("window.__A.myId()"))

        await B.goto(BASE + q, wait_until="load"); await B.wait_for_timeout(2500)
        await B.locator('.class-card[data-cls="ranger"]').click()
        await B.locator('#nameInput').fill("별빛궁수")
        await B.locator('#btnStart').click()
        await wait_for(B, "window.__A && window.__A.started")
        print("B started, id:", await B.evaluate("window.__A.myId()"))

        # wait for peers to see each other
        ok = await wait_for(A, "window.__A.peers().length >= 1", 30000)
        okB = await wait_for(B, "window.__A.peers().length >= 1", 30000)
        print("peers synced: A->", ok, await A.evaluate("window.__A.peers()"), "| B->", okB, await B.evaluate("window.__A.peers()"))
        print("host: A", await A.evaluate("window.__A.hostId() === window.__A.myId()"), "| B", await B.evaluate("window.__A.hostId() === window.__A.myId()"))
        await A.wait_for_timeout(1200)

        # A moves; B should see position update
        apos0 = await A.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        await A.keyboard.down("KeyW"); await A.wait_for_timeout(1800); await A.keyboard.up("KeyW")
        await A.wait_for_timeout(1200)
        apos1 = await A.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        bsees = await B.evaluate("window.__A.peers()[0]")
        print("A moved:", apos0, "->", apos1, "| B sees A peer:", bsees)
        await B.screenshot(path=f"{OUT}/10-multi-B-sees-A.png")

        # chat A -> B and B -> A
        await A.keyboard.press("Enter")
        await A.wait_for_timeout(200)
        await A.keyboard.type("안녕! 같이 보스 잡으러 가자")
        await A.keyboard.press("Enter")
        okChat1 = await wait_for(B, "document.getElementById('chatLog').innerText.includes('같이 보스 잡으러 가자')", 8000)
        await B.keyboard.press("Enter"); await B.wait_for_timeout(200)
        await B.keyboard.type("좋아 나도 금방 갈게")
        await B.keyboard.press("Enter")
        okChat2 = await wait_for(A, "document.getElementById('chatLog').innerText.includes('나도 금방 갈게')", 8000)
        print("chat A->B:", okChat1, "| chat B->A:", okChat2)

        # skill sync: A teleports to a slime, B too; A casts whirl; B should receive fx
        ms = await A.evaluate("window.__A.monsters()")
        slime = [m for m in ms if m['type'] == 'slime'][2]
        print("target slime:", slime)
        await A.evaluate(f"window.__A.teleport({slime['x']+2}, {slime['z']+2})")
        await B.evaluate(f"window.__A.teleport({slime['x']-2}, {slime['z']+2})")
        await A.wait_for_timeout(900)
        fxB0 = await B.evaluate("window.__A.fxCount")
        await A.keyboard.press("Digit3")   # whirl
        await A.wait_for_timeout(800)
        fxB1 = await B.evaluate("window.__A.fxCount")
        print("B fx count after A whirl:", fxB0, "->", fxB1)
        await B.wait_for_timeout(1200)
        bmon = await B.evaluate(f"window.__A.state.monsters.find(m=>m.id=={slime['id']})")
        print("slime hp seen by B after A attack:", bmon['hp'], "/", bmon['maxHp'], "dead:", bmon['dead'])
        await B.screenshot(path=f"{OUT}/11-multi-B-combat.png")

        # B attacks slime too -> A should see hp change; kill by B
        await B.evaluate("""(() => { const p = window.__A.self; const m = window.__A.state.monsters.find(m=>m.id==%d); if (m) { const dx = m.x - p.x, dz = m.z - p.z; p.yaw = Math.atan2(dx, dz); } })()""" % slime['id'])
        for i in range(16):
            dead = await A.evaluate(f"window.__A.state.monsters.find(m=>m.id=={slime['id']}).dead")
            if dead: break
            await B.keyboard.press("Digit1")
            await B.wait_for_timeout(400)
        await B.wait_for_timeout(1200)
        print("after B attacks -> slime on A:", await A.evaluate(f"(m=>({{hp:m.hp, dead:m.dead}}))(window.__A.state.monsters.find(m=>m.id=={slime['id']}))"), "| on B:", await B.evaluate(f"(m=>({{hp:m.hp, dead:m.dead}}))(window.__A.state.monsters.find(m=>m.id=={slime['id']}))"))
        print("B quest/gold:", await B.evaluate("({q: window.__A.self.questProgress, gold: window.__A.self.gold, xp: window.__A.self.xp})"), "| A gold:", await A.evaluate("window.__A.self.gold"))

        # boss sync: A goes to boss; boss HP shared & B sees telegraphs/fx
        await A.evaluate("window.__A.teleport(0, 69)")
        await A.wait_for_timeout(1500)
        await A.evaluate("window.__A.damageNearest(900)")
        await A.wait_for_timeout(900)
        bossA = await A.evaluate("window.__A.openBoss()")
        bossB = await B.evaluate("window.__A.openBoss()")
        print("boss hp A:", bossA and bossA['hp'], "| boss hp B:", bossB and bossB['hp'])
        # B teleports to watch boss too
        await B.evaluate("window.__A.setHp(1); window.__A.teleport(0, 66)")
        await B.wait_for_timeout(4500)
        fxB2 = await B.evaluate("window.__A.fxCount")
        print("B fx near boss:", fxB2, "| boss aggros:", await A.evaluate("window.__A.openBoss() && window.__A.openBoss().boss && window.__A.openBoss().boss.aggro"))
        await B.screenshot(path=f"{OUT}/12-multi-B-boss.png")
        await A.screenshot(path=f"{OUT}/13-multi-A-boss.png")
        print("errors A:", logsA[:8], "| errors B:", logsB[:8])
        await browser.close()

asyncio.run(main())
