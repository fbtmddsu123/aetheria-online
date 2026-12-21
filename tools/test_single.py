import asyncio, sys, os, time
from playwright.async_api import async_playwright

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = "/workspace/downloads/2026-12-21-mmorpg-local"
os.makedirs(OUT, exist_ok=True)

async def wait_for(page, expr, timeout=20000, interval=300):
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
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = await ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text[:250]}") if m.type in ("error","warning") else None)
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
        bad = []
        page.on("response", lambda r: bad.append((r.status, r.url[:120])) if r.status >= 400 else None)
        await page.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=60000)
        await page.wait_for_timeout(2500)
        # class select blade, start
        await page.locator('.class-card[data-cls="blade"]').click()
        await page.locator('#nameInput').fill("검사테스터")
        await page.locator('#btnStart').click()
        await wait_for(page, "window.__A && window.__A.started")
        await page.wait_for_timeout(1500)
        print("start fps:", await page.evaluate("window.__A.fps"))

        # --- 1) NPC dialogue & inventory
        await page.evaluate("window.__A.teleport(-7.2, -6.2)")
        await page.wait_for_timeout(900)
        print("interact visible:", await page.locator("#interactBtn").is_visible(), "|", await page.locator("#interactBtn").inner_text())
        await page.keyboard.press("KeyF")
        await page.wait_for_timeout(500)
        print("dialogue:", (await page.locator("#dlgTitle").inner_text()), "|", (await page.locator("#dlgText").inner_text())[:60].replace("\n"," "))
        await page.locator('#dlgOptions button[data-act="close"]').click()
        await page.keyboard.press("KeyI")
        await page.wait_for_timeout(500)
        print("modal open:", await page.locator("#modal").is_visible(), "| title:", await page.locator("#modalTitle").inner_text())
        g0 = await page.evaluate("window.__A.self.gold")
        await page.locator('#modalBody button[data-enhance="weapon"]').click()
        await page.wait_for_timeout(400)
        print("enhance: gold", g0, "->", await page.evaluate("window.__A.self.gold"), "| weapon+", await page.evaluate("window.__A.self.equip.weapon"), "| atk", await page.evaluate("window.__A.self.atk"))
        await page.screenshot(path=f"{OUT}/04-inventory.png")
        await page.locator("#modalClose").click()

        # --- 2) Plains combat (slime)
        # find nearest slime spawn pos from monsters()
        ms = await page.evaluate("window.__A.monsters()")
        slimes = [m for m in ms if m['type'] == 'slime']
        s0 = slimes[0]
        print("slime0:", s0)
        await page.evaluate(f"window.__A.teleport({s0['x'] + 1.5}, {s0['z'] + 1.5})")
        await page.wait_for_timeout(1200)
        # aim towards slime: set mouse at screen point near slime? simpler: face slime by moving slightly with keyboard then attack with key1 (auto aim? desk aim uses mouse pos)
        # move mouse to center-ish (crosshair towards forward). We'll rely on facing: mouseActive false initially -> aim forward
        # face the slime using teleport + small key taps: compute yaw needed and move towards it with keys briefly
        await page.evaluate(f"""(() => {{ const p = window.__A.self; const dx = {s0['x']} - p.x, dz = {s0['z']} - p.z; p.yaw = Math.atan2(dx, dz); }})()""")
        await page.wait_for_timeout(200)
        hp_before = await page.evaluate(f"window.__A.state.monsters.find(m=>m.id=={s0['id']}).hp")
        for i in range(3):
            await page.keyboard.press("Digit1")
            await page.wait_for_timeout(450)
        await page.wait_for_timeout(500)
        hp_after = await page.evaluate(f"window.__A.state.monsters.find(m=>m.id=={s0['id']}).hp")
        print("slime hp:", hp_before, "->", hp_after, "| combo:", await page.evaluate("window.__A.self.combo"))
        await page.screenshot(path=f"{OUT}/05-plains-combat.png")
        # keep attacking until dead (or use dash/whirl)
        for i in range(14):
            st = await page.evaluate(f"window.__A.state.monsters.find(m=>m.id=={s0['id']}).dead")
            if st: break
            await page.evaluate("(() => { const p = window.__A.self; const m = window.__A.state.monsters.find(m=>m.id==%d); if (m) { const dx = m.x - p.x, dz = m.z - p.z; p.yaw = Math.atan2(dx, dz); } })()" % s0['id'])
            await page.keyboard.press("Digit2")
            await page.wait_for_timeout(300)
            await page.keyboard.press("Digit1")
            await page.wait_for_timeout(350)
        await page.wait_for_timeout(600)
        print("slime dead:", await page.evaluate(f"window.__A.state.monsters.find(m=>m.id=={s0['id']}).dead"), "| quest:", await page.evaluate("({idx: window.__A.self.questIdx, prog: window.__A.self.questProgress, ready: window.__A.self.questReady, gold: window.__A.self.gold, xp: window.__A.self.xp})"))
        print("player hp after fight:", await page.evaluate("window.__A.self.hp"))
        # player hurt test: teleport next to another slime and wait
        s1 = slimes[1]
        await page.evaluate(f"window.__A.teleport({s1['x'] + 0.5}, {s1['z'] + 0.5})")
        hp0 = await page.evaluate("window.__A.self.hp")
        await wait_for(page, f"window.__A.self.hp < {hp0}", 12000)
        print("took damage from slime:", hp0, "->", await page.evaluate("window.__A.self.hp"))
        # potion
        await page.keyboard.press("Digit4")
        await page.wait_for_timeout(500)
        print("potion heal -> hp", await page.evaluate("window.__A.self.hp"), "| potions", await page.evaluate("window.__A.self.potions"))

        # --- 3) Ruins (skeleton/golem)
        ru = [m for m in await page.evaluate("window.__A.monsters()") if m['type'] == 'golem'][0]
        await page.evaluate(f"window.__A.teleport({ru['x'] + 6}, {ru['z'] + 6})")
        await page.wait_for_timeout(1600)
        await page.screenshot(path=f"{OUT}/06-ruins.png")
        print("ruins nearby:", await page.evaluate("window.__A.nearestMonster()"))

        # --- 4) Caldera boss
        await page.evaluate("window.__A.teleport(0, 69)")
        await page.wait_for_timeout(1500)
        await page.evaluate("window.__A.setHp(1)")
        await page.wait_for_timeout(2000)
        print("boss state:", await page.evaluate("window.__A.openBoss()"))
        print("boss bar visible:", await page.locator("#bossBar").is_visible(), "|", await page.locator("#bbName").inner_text(), await page.locator("#bbText").inner_text())
        # wait for a telegraph + screenshot
        await page.wait_for_timeout(3500)
        await page.screenshot(path=f"{OUT}/07-boss-fight.png")
        print("boss after 6s:", await page.evaluate("({b: window.__A.openBoss(), hp: window.__A.self.hp, fx: window.__A.fxCount})"))
        # damage boss to enrage
        await page.evaluate("window.__A.damageNearest(1700)")
        await page.wait_for_timeout(1200)
        print("boss after dmg:", await page.evaluate("({hp: window.__A.openBoss().hp, enraged: window.__A.openBoss().boss.enraged, phase: window.__A.openBoss().boss})"))
        await page.wait_for_timeout(2500)
        await page.screenshot(path=f"{OUT}/08-boss-enraged.png")
        print("boss bar phase text:", await page.locator("#bbPhase").inner_text())
        print("player hp:", await page.evaluate("window.__A.self.hp"), "dead:", await page.evaluate("window.__A.self.dead"))
        print("fps end:", await page.evaluate("window.__A.fps"))
        print("logs:", logs[:25])
        print("bad:", bad[:10])
        await browser.close()

asyncio.run(main())
