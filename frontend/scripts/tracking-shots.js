const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
async function login(p, phone, pw) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 8 });
  await p.type('input[type="password"]', pw, { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
}
const toCard = (p) => p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("مكان المنفّذ")); if (el) el.scrollIntoView({block:"center"}); });
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,160)));
  const shot = async (n) => { await new Promise(r=>setTimeout(r,900)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  // DENIED path first: no geolocation permission
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("card:", await p.evaluate(() => { const m = document.body.innerText.match(/مكان المنفّذ[\s\S]{0,120}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await toCard(p);
  await shot("track-1-executor-card.png");
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").includes("شارك مكاني")); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 4000));
  console.log("denied notice:", await p.evaluate(() => { const m = document.body.innerText.match(/مكان المنفّذ[\s\S]{0,220}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await toCard(p);
  await shot("track-2-denied.png");
  await b.close();
})();
