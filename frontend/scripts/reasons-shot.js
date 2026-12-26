/**
 * The tracking section, in Arabic, on two tasks: one that went the happy path
 * (system steps that used to print English) and one with a dispute (a person's
 * own words, which must survive untouched).
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

async function shoot(p, id, tag) {
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(2500);
  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim().startsWith("تتبع"));
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(900);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(500);
  await p.screenshot({ path: `/downloads/${tag}.png` });
  const text = await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim().startsWith("تتبع"));
    return heading?.parentElement?.innerText.replace(/\n+/g, " | ") ?? "not found";
  });
  console.log(`task ${id}:`, text.slice(0, 900));
  console.log(`task ${id} english left:`, /[A-Za-z]{4,}/.test(text.replace(/Customer|offer/gi, "")));
}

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
  await shoot(p, 26, "reasons-task");
  await shoot(p, 21, "reasons-dispute");
  await b.close();
})();
