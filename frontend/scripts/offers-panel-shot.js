const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);
  for (const id of [37, 28]) {
    await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2", timeout: 60000 });
    await sleep(3500);
    await p.evaluate(() => {
      const h = [...document.querySelectorAll("h2")].find((x) => x.innerText.trim() === "العروض");
      h?.scrollIntoView({ block: "start" });
    });
    await sleep(800);
    await p.evaluate(() => window.scrollBy(0, -80));
    await sleep(500);
    await p.screenshot({ path: `/downloads/offers-${id}.png` });
    const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
    const i = text.indexOf("العروض");
    console.log(`task ${id}:`, i >= 0 ? text.slice(i, i + 420) : "NO OFFERS SECTION: " + text.slice(0, 200));
  }
  await b.close();
})();
