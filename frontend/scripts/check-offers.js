const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("response", async (r) => { if (r.url().includes("/offers/")) { let t=""; try{t=await r.text();}catch(e){} console.log("OFFER RESP", r.status(), r.request().method(), t.slice(0,200)); } });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000031"); await p.type("#password", "Exec1Test!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  await p.goto(`${BASE}/tasks/21`, { waitUntil: "networkidle2" }); await sleep(2500);
  const txt = await p.evaluate(() => document.body.innerText.match(/العروض[\s\S]{0,700}/)?.[0].replace(/\n/g," | ") ?? "none");
  console.log("EXEC PAGE:", txt.slice(0, 800));
  await b.close();
})();
