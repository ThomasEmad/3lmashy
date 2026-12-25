const puppeteer = require("puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2" });
  await sleep(4000);
  const info = await page.evaluate(() => {
    const pin = document.querySelector(".map-pin");
    if (!pin) return { found: false };
    const r = pin.getBoundingClientRect();
    return {
      found: true,
      cls: pin.className,
      parentCls: pin.parentElement ? pin.parentElement.className : "",
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      html: pin.outerHTML.slice(0, 160),
    };
  });
  console.log(JSON.stringify(info));
  if (info.found) {
    await page.evaluate(() => document.querySelector(".map-pin").click());
    await sleep(1500);
    const open = await page.evaluate(() =>
      [...document.querySelectorAll("button")].some((b) => b.textContent.includes("شوف تفاصيل المشوار")),
    );
    console.log("synthetic click opened card:", open);
    if (!open) {
      await page.mouse.click(info.rect.x + info.rect.w / 2, info.rect.y + info.rect.h / 2);
      await sleep(1500);
      console.log(
        "mouse click opened card:",
        await page.evaluate(() =>
          [...document.querySelectorAll("button")].some((b) => b.textContent.includes("شوف تفاصيل المشوار")),
        ),
      );
    }
  }
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e.message);
  process.exit(1);
});
