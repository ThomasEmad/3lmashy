const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', "01000000032", { delay: 8 });
  await p.type('input[type="password"]', "Exec2Test!2026", { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  console.log("offer line:", await p.evaluate(() => { const m = document.body.innerText.match(/عرضك الحالي[\s\S]{0,80}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await p.evaluate(() => { const el=[...document.querySelectorAll("span")].find(x=>(x.textContent||"").includes("عرضك الحالي")); if (el) el.scrollIntoView({block:"center"}); });
  await new Promise(r => setTimeout(r, 800));
  await p.screenshot({ path: "/downloads/hcode-8-executor-offer-arabic.png" });
  await b.close();
})();
