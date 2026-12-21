import asyncio, sys, os, time
from playwright.async_api import async_playwright

PORT = int(sys.argv[1]) if len(sys.argv) > 1 else 8765
BASE = f"http://127.0.0.1:{PORT}/index.html"
OUT = "/workspace/downloads/2026-12-21-mmorpg-local"
os.makedirs(OUT, exist_ok=True)

async def main():
    async with async_playwright() as p:
        browser = await p.chromium.launch(args=["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required"])
        ctx = await browser.new_context(viewport={"width": 390, "height": 844}, device_scale_factor=2, is_mobile=True, has_touch=True, locale="ko-KR",
            user_agent="Mozilla/5.0 (Linux; Android 14; SM-S911N) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/122.0.0.0 Mobile Safari/537.36")
        page = await ctx.new_page()
        logs = []
        page.on("console", lambda m: logs.append(f"[{m.type}] {m.text[:200]}") if m.type in ("error","warning") else None)
        page.on("pageerror", lambda e: logs.append(f"[pageerror] {e}"))
        await page.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=60000)
        await page.wait_for_timeout(3500)
        print("touch class:", await page.evaluate("document.body.classList.contains('touch')"))
        await page.screenshot(path=f"{OUT}/20-mobile-start.png")
        # select ranger & start
        await page.locator('.class-card[data-cls="ranger"]').tap()
        await page.wait_for_timeout(300)
        await page.locator('#nameInput').fill("모바일궁수")
        await page.locator('#btnStart').tap()
        await page.wait_for_timeout(2500)
        print("started:", await page.evaluate("window.__A && window.__A.started"), "| fps:", await page.evaluate("window.__A && window.__A.fps"))
        await page.screenshot(path=f"{OUT}/21-mobile-game.png")
        # bounding boxes overlap check
        boxes = await page.evaluate("""() => {
          const ids = ['playerFrame','questTracker','minimapWrap','topBtns','chatWrap','btnChatToggle','joystick','skillBar','bossBar'];
          const out = {};
          for (const id of ids) { const el = document.getElementById(id); const r = el.getBoundingClientRect(); const cs = getComputedStyle(el); out[id] = (cs.display==='none'||r.width===0) ? null : [Math.round(r.left), Math.round(r.top), Math.round(r.right), Math.round(r.bottom)]; }
          return out;
        }""")
        print("boxes:", boxes)
        def overlap(a, b):
            if not a or not b: return False
            return not (a[2] <= b[0] or b[2] <= a[0] or a[3] <= b[1] or b[3] <= a[1])
        names = list(boxes.keys())
        for i in range(len(names)):
            for j in range(i+1, len(names)):
                if overlap(boxes[names[i]], boxes[names[j]]):
                    print("OVERLAP:", names[i], names[j], boxes[names[i]], boxes[names[j]])
        # joystick drag (mouse events -> pointer events)
        jb = await page.locator("#joystick").bounding_box()
        cx, cy = jb['x'] + jb['width']/2, jb['y'] + jb['height']/2
        p0 = await page.evaluate("({x: window.__A.self.x, z: window.__A.self.z})")
        await page.mouse.move(cx, cy); await page.mouse.down(); await page.mouse.move(cx, cy - 42, steps=4)
        await page.wait_for_timeout(1800)
        await page.mouse.up()
        p1 = await page.evaluate("({x: window.__A.self.x, z: window.__A.self.z, st: window.__A.self.state})")
        print("joystick move:", p0, "->", p1)
        # tap skill buttons
        await page.locator('#skillGroup .skill-btn[data-idx="0"]').tap()
        await page.wait_for_timeout(400)
        await page.locator('#skillGroup .skill-btn[data-idx="1"]').tap()
        await page.wait_for_timeout(500)
        print("cast via tap: cds", await page.evaluate("window.__A.self.cds.map(c=>+(c - window.__A.time).toFixed(2))"))
        await page.screenshot(path=f"{OUT}/22-mobile-skill.png")
        # camera drag on canvas (right side)
        await page.mouse.move(300, 300); await page.mouse.down(); await page.mouse.move(220, 300, steps=5); await page.mouse.up()
        await page.wait_for_timeout(300)
        # chat toggle
        await page.locator('#btnChatToggle').tap()
        await page.wait_for_timeout(300)
        await page.locator('#chatInput').fill("모바일에서 채팅")
        await page.locator('#btnChatSend').tap()
        await page.wait_for_timeout(400)
        print("chat log:", (await page.locator("#chatLog").inner_text())[-60:].replace("\n"," | "))
        # inventory modal on mobile
        await page.locator('#btnBag').tap()
        await page.wait_for_timeout(400)
        await page.screenshot(path=f"{OUT}/23-mobile-inventory.png")
        await page.locator('#modalClose').tap()
        # boss on mobile
        await page.evaluate("window.__A.teleport(0, 68.5)")
        await page.wait_for_timeout(3500)
        await page.screenshot(path=f"{OUT}/24-mobile-boss.png")
        print("fps mobile end:", await page.evaluate("window.__A.fps"), "| boss bar:", await page.locator("#bossBar").is_visible())
        print("logs:", logs[:10])
        await browser.close()

asyncio.run(main())
