import asyncio, sys, os, time
from playwright.async_api import async_playwright

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = "/workspace/downloads/2026-12-21-mmorpg-local"

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
        ctx = await browser.new_context(viewport={"width": 1280, "height": 720}, device_scale_factor=1)
        page = await ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text[:200]}") if m.type in ("error",) else None)
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
        await page.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=60000)
        await page.wait_for_timeout(2500)
        await page.locator('.class-card[data-cls="blade"]').click()
        await page.locator('#nameInput').fill("화염사냥꾼")
        await page.locator('#btnStart').click()
        await page.wait_for_timeout(1500)
        await page.evaluate("window.__A.teleport(0, 61); window.__A.setCamYaw(0); window.__A.setYaw(0); window.__A.setHp(1)")
        await page.wait_for_timeout(1600)
        print("boss aggro:", await page.evaluate("window.__A.openBoss()"))
        # dodge i-frame check
        await page.keyboard.press("ShiftLeft")
        await page.wait_for_timeout(80)
        hp0 = await page.evaluate("window.__A.self.hp")
        await page.evaluate("window.__A.hurtSelf(100, 'boss')")
        hp1 = await page.evaluate("window.__A.self.hp")
        print("i-frame dodge: hp", hp0, "->", hp1, "| invuln remain", await page.evaluate("+(window.__A.self.invulnUntil - window.__A.time).toFixed(2)"))
        # wait for patterns & capture
        for i in range(8):
            await page.wait_for_timeout(1500)
            info = await page.evaluate("({fx: window.__A.fxCount, hp: window.__A.self.hp, dead: window.__A.self.dead, boss: window.__A.openBoss() && {hp: window.__A.openBoss().hp, st: window.__A.openBoss().state, pat: window.__A.openBoss().boss && window.__A.openBoss().boss.patternIdx, cast: window.__A.openBoss().boss && window.__A.openBoss().boss.casting}, toast: document.getElementById('toasts').innerText.replace(/\\n/g,' | ')})")
            print(f"t+{(i+1)*1.5:.1f}s", info)
            if i in (1, 2, 4):
                await page.screenshot(path=f"{OUT}/30-boss-{i}.png")
        # enrage
        await page.evaluate("window.__A.setHp(1); window.__A.damageNearest(2500)")
        await page.wait_for_timeout(1800)
        print("after big dmg:", await page.evaluate("({hp: window.__A.openBoss().hp, boss: window.__A.openBoss().boss, bbPhase: document.getElementById('bbPhase').innerText, bbText: document.getElementById('bbText').innerText})"))
        await page.wait_for_timeout(1200)
        await page.screenshot(path=f"{OUT}/31-boss-enraged.png")
        print("logs:", logs[:6])
        await browser.close()

asyncio.run(main())
