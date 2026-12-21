import asyncio, sys, os, time
from playwright.async_api import async_playwright

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = "/workspace/downloads/2026-12-21-mmorpg-local"
os.makedirs(OUT, exist_ok=True)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
        ctx = await browser.new_context(viewport={"width": 1440, "height": 900})
        page = await ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text[:300]}"))
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
        bad = []
        page.on("response", lambda r: bad.append((r.status, r.url[:120])) if r.status >= 400 else None)
        await page.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=60000)
        await page.wait_for_timeout(4500)
        print("started?", await page.evaluate("window.__A && window.__A.started"))
        print("fps on start:", await page.evaluate("window.__A && window.__A.fps"))
        print("gl:", await page.evaluate("(()=>{const c=document.getElementById('scene'); const gl=c.getContext('webgl2')||c.getContext('webgl'); return gl? gl.getParameter(gl.VERSION):'none'})()"))
        print("net open:", await page.evaluate("window.__A && window.__A.net.channel.openCount"))
        print("net status text:", await page.locator("#netStatus").inner_text())
        await page.screenshot(path=f"{OUT}/00-start.png")
        # choose mage then blade, start
        await page.locator('.class-card[data-cls="mage"]').click()
        await page.wait_for_timeout(300)
        await page.locator('#nameInput').fill("테스터기사")
        await page.locator('#btnStart').click()
        await page.wait_for_timeout(2500)
        print("after start:", await page.evaluate("({started: window.__A.started, self: window.__A.self && {name: window.__A.self.name, cls: window.__A.self.cls, hp: window.__A.self.hp, x: window.__A.self.x, z: window.__A.self.z}, host: window.__A.hostId(), myId: window.__A.myId(), fps: window.__A.fps})"))
        await page.screenshot(path=f"{OUT}/01-game-start.png")
        # walk forward 2s
        await page.keyboard.down("KeyW")
        await page.wait_for_timeout(2000)
        await page.keyboard.up("KeyW")
        print("after walk:", await page.evaluate("({x: window.__A.self.x, z: window.__A.self.z, st: window.__A.self.state, nearest: window.__A.nearestMonster(), fps: window.__A.fps})"))
        await page.screenshot(path=f"{OUT}/02-walked.png")
        # attack nearest dummy: teleport near dummy (0, 14.2) facing -z? dummies at z 11.5..12.2
        await page.evaluate("window.__A.teleport(0, 14.5)")
        await page.wait_for_timeout(400)
        # aim at dummy with mouse: dummy at (0, 12.2); project to screen? Use keyboard 1 while facing? set facing via mouse move to center of screen
        await page.mouse.move(720, 380)
        await page.wait_for_timeout(200)
        await page.keyboard.press("Digit1")
        await page.wait_for_timeout(600)
        await page.keyboard.press("Digit1")
        await page.wait_for_timeout(600)
        print("after attack:", await page.evaluate("({yaw: window.__A.self.yaw, combo: window.__A.self.combo, cds: window.__A.self.cds, dummy: window.__A.monsters().slice(0,3), nearest: window.__A.nearestMonster()})"))
        await page.screenshot(path=f"{OUT}/03-attack.png")
        print("fps now:", await page.evaluate("window.__A.fps"))
        print("logs:", logs[:25])
        print("bad:", bad[:10])
        await browser.close()

asyncio.run(main())
