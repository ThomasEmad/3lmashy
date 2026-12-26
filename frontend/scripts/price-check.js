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
  await p.goto(`${BASE}/tasks/21`, { waitUntil: "networkidle2" }); await sleep(2500);
  console.log("HEADER:", await p.evaluate(() => document.body.innerText.match(/سعر المشوار المتفق عليه[\s\S]{0,120}/)?.[0].replace(/\n/g," | ") ?? "none"));
  console.log("VALUE:", await p.evaluate(() => document.body.innerText.match(/حساب القيمة[\s\S]{0,220}/)?.[0].replace(/\n/g," | ") ?? "none"));
  await p.screenshot({ path: "/downloads/price-1-task.png" });
  await p.goto(`${BASE}/tasks`, { waitUntil: "networkidle2" }); await sleep(2000);
  console.log("CARD:", await p.evaluate(() => document.body.innerText.match(/سعر المشوار[\s\S]{0,80}/)?.[0].replace(/\n/g," | ") ?? "none"));
  await p.screenshot({ path: "/downloads/price-2-list.png", fullPage: true });
  await b.close();
})();
