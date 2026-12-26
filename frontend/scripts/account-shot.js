/**
 * حسابي, as the executor sees it: the wallet with its movements under the
 * balance, and the places he saved.
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", "01000000031");
  await p.type("#password", "Exec1Test!2026");
  await p.click("button[type=submit]");
  await sleep(4000);
  await p.goto(`${BASE}/account`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await p.screenshot({ path: "/downloads/account-executor.png" });
  console.log((await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 900));
  await b.close();
})();
