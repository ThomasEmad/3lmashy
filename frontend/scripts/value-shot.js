const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 45000 });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3500);
  await p.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2", timeout: 45000 });
  await sleep(2500);
  await p.evaluate(() => window.scrollBy(0, 430));
  await sleep(1200);
  await p.screenshot({ path: "/downloads/dark5-details-value2.png" });
  console.log(await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 400)));
  await b.close();
})();
