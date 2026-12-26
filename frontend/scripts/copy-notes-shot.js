/**
 * The three notes from the owner, photographed on the deployed site.
 *
 * One task page: the chat box says nothing about what not to write, the section
 * is تتبع الطلب, and the evidence block is not on the page at all.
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
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);
  await p.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);

  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "الكلام بينكم");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(1000);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(600);
  await p.screenshot({ path: "/downloads/copy-chat.png" });

  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim().startsWith("تتبع"));
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(1000);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(600);
  await p.screenshot({ path: "/downloads/copy-track.png" });

  const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("has numbers warning:", /ممنوع تبادل|أرقام أو|متحطش رقم|متكتبش رقم/.test(text));
  console.log("has evidence block:", /الإثباتات/.test(text));
  console.log("has tracking heading:", /تتبع الطلب/.test(text));
  console.log("has old heading:", /حكاية الطلب/.test(text));
  console.log("chat:", (text.split("الكلام بينكم")[1] ?? "").slice(0, 220));
  await b.close();
})();
