/**
 * The commission, on the two screens that show it.
 *
 * The customer's task page: whose number each line is, and what he pays. The
 * executor's money page: what arrived, the gross it came from and the cut
 * between them.
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

async function login(p, phone, password) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", phone);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await sleep(4000);
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(2500);
  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "حساب القيمة");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(1000);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(600);
  await p.screenshot({ path: "/downloads/commission-customer.png" });
  const value = await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "حساب القيمة");
    return heading?.parentElement?.innerText.replace(/\n+/g, " | ") ?? "not found";
  });
  console.log("customer value block:", value);

  await login(p, "01000000031", "Exec1Test!2026");
  await p.goto(`${BASE}/earnings`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await p.screenshot({ path: "/downloads/commission-earnings.png" });
  console.log("earnings:", (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 800));
  await b.close();
})();
