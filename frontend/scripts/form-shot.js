const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,150)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" }); await sleep(2500);
  const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | "));
  console.log("HAS SCHEDULE CARD:", text.includes("محتاجه إمتى؟"));
  console.log("ORDER:", text.slice(text.indexOf("محتاجه إمتى؟") - 120, text.indexOf("محتاجه إمتى؟") + 160));
  await p.screenshot({ path: "/downloads/form-1-schedule.png", fullPage: true });
  await b.close();
})();
