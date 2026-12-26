const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
async function login(p, phone, pw) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 8 });
  await p.type('input[type="password"]', pw, { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
}
const clickByText = (p, t) => p.evaluate((x) => {
  const b = [...document.querySelectorAll("button")].find(y => (y.textContent||"").includes(x));
  if (b) { b.scrollIntoView({block:"center"}); b.click(); } return !!b;
}, t);
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,200)));
  const shot = async (n) => { await new Promise(r=>setTimeout(r,800)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  console.log("panel:", await p.evaluate(() => { const m = document.body.innerText.match(/النزاعات[\s\S]{0,120}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  console.log("open form:", await clickByText(p, "افتح نزاع"));
  await new Promise(r => setTimeout(r, 1200));
  await p.evaluate(() => { const s=document.querySelector("select"); if (s) { s.value="MISSING_ITEM"; s.dispatchEvent(new Event("change",{bubbles:true})); } });
  const ta = await p.$("textarea");
  if (ta) await ta.type("الشنطة وصلت مفتوحة وفيها حاجة ناقصة، والمنفّذ مش بيرد على التليفون جوه التطبيق.", { delay: 5 });
  await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("النزاعات")); if (el) el.scrollIntoView({block:"center"}); });
  await shot("dispute-1-form.png");
  console.log("submit:", await clickByText(p, "ابعت النزاع"));
  await new Promise(r => setTimeout(r, 4500));
  console.log("after:", await p.evaluate(() => { const m = document.body.innerText.match(/النزاعات[\s\S]{0,200}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("النزاعات")); if (el) el.scrollIntoView({block:"center"}); });
  await shot("dispute-2-open.png");
  await b.close();
})();
