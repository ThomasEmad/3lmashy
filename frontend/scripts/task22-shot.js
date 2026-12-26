const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/22`, { waitUntil: "networkidle2" }); await sleep(2500);
  console.log(await p.evaluate(() => document.body.innerText.match(/العروض[\s\S]{0,260}/)?.[0].replace(/\n/g," | ") ?? "none"));
  await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>x.textContent.includes("العروض")); if (el) el.scrollIntoView({block:"start"}); });
  await sleep(500);
  await p.screenshot({ path: "/downloads/offers-empty-22.png" });
  await b.close();
})();
