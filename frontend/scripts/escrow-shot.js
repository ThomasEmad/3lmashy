/**
 * The payment panel on two tasks: one finished (money with the executor) and
 * one disputed (money still held).
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

async function shoot(p, id, tag) {
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3500);
  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "الدفع");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(900);
  await p.evaluate(() => window.scrollBy(0, -80));
  await sleep(600);
  await p.screenshot({ path: `/downloads/${tag}.png` });
  const text = await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "الدفع");
    return heading?.parentElement?.innerText.replace(/\n+/g, " | ") ?? "payment panel not found";
  });
  console.log(`task ${id}:`, text.slice(0, 400));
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
  await shoot(p, 26, "escrow-done");
  await shoot(p, 21, "escrow-disputed");
  await b.close();
})();
