const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2];
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2500);
  const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | "));
  console.log("PAGE:", text.slice(0, 1600));
  console.log("HAS 25 kg:", /25\s*كيلو|٢٥\s*كيلو/.test(text), "| HAS مخصص:", text.includes("مخصص"), "| HAS حجم:", text.includes("حجم"));
  await p.screenshot({ path: `/downloads/walk-6-task-${id}.png`, fullPage: true });
  await b.close();
})();
