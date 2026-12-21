import asyncio, time
from playwright.async_api import async_playwright
BASE = "https://aetheria-online.vercel.app/"

async def wait_for(page, expr, timeout=15000, interval=300):
    t0 = time.time()
    while time.time() - t0 < timeout / 1000:
        try:
            if await page.evaluate(expr): return True
        except Exception: pass
        await page.wait_for_timeout(interval)
    return False

async def main():
    async with async_playwright() as p:
        args = ["--no-sandbox","--use-gl=angle","--use-angle=swiftshader","--enable-unsafe-swiftshader","--autoplay-policy=no-user-gesture-required","--disable-gpu-watchdog"]
        bA = await p.chromium.launch(args=args); bB = await p.chromium.launch(args=args)
        cA = await bA.new_context(viewport={"width": 900, "height": 560}); cB = await bB.new_context(viewport={"width": 800, "height": 500})
        A = await cA.new_page(); B = await cB.new_page()
        await A.goto(BASE + "?t=" + str(int(time.time())), wait_until="load", timeout=90000); await A.wait_for_timeout(2500)
        await A.locator('#nameInput').fill("달빛기사"); await A.locator('#btnStart').click()
        await wait_for(A, "window.__A && window.__A.started")
        await B.goto(BASE + "?t=" + str(int(time.time())+3), wait_until="load", timeout=90000); await B.wait_for_timeout(2500)
        await B.locator('#nameInput').fill("별빛궁수"); await B.locator('#btnStart').click()
        await wait_for(B, "window.__A && window.__A.started")
        print("peers:", await wait_for(A, "window.__A.peers().length >= 1", 35000), await wait_for(B, "window.__A.peers().length >= 1", 35000))
        # A -> B
        await A.keyboard.press("Enter"); await wait_for(A, "document.activeElement === document.getElementById('chatInput')", 4000)
        await A.keyboard.type("안녕! 보스 잡으러 가자"); await A.keyboard.press("Enter")
        print("A->B received:", await wait_for(B, "document.getElementById('chatLog').innerText.includes('보스 잡으러 가자')", 10000))
        # B -> A
        await B.keyboard.press("Enter"); okf = await wait_for(B, "document.activeElement === document.getElementById('chatInput')", 4000)
        print("B focus:", okf)
        await B.keyboard.type("좋아 같이 가자")
        print("B input value:", await B.evaluate("document.getElementById('chatInput').value"))
        await B.keyboard.press("Enter")
        await B.wait_for_timeout(1500)
        print("B log:", (await B.locator("#chatLog").inner_text()).replace("\n", " | "))
        ok = await wait_for(A, "document.getElementById('chatLog').innerText.includes('좋아 같이 가자')", 8000)
        print("B->A received:", ok)
        print("A log:", (await A.locator("#chatLog").inner_text()).replace("\n", " | "))
        try: print("A peers:", await A.evaluate("window.__A.peers().map(p=>p.id)"), "B id:", await B.evaluate("window.__A.myId()"), "A id:", await A.evaluate("window.__A.myId()"))
        except Exception as e: print("eval err", e)
        await bA.close(); await bB.close()
asyncio.run(main())
