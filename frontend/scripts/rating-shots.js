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
const toRating = (p) => p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("التقييم")); if (el) el.scrollIntoView({block:"center"}); });
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,200)));
  const shot = async (n) => { await new Promise(r=>setTimeout(r,800)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  console.log("card:", await p.evaluate(() => { const m = document.body.innerText.match(/التقييم[\s\S]{0,90}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  console.log("open:", await clickByText(p, "قيّم"));
  await new Promise(r => setTimeout(r, 1000));
  const ta = await p.$("textarea");
  if (ta) await ta.type("وصل بسرعة وبحالة كويسة، وتعامل محترم.", { delay: 5 });
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").trim()==="5"); if (btn) btn.click(); });
  await toRating(p);
  await shot("rating-1-form.png");
  console.log("submit:", await clickByText(p, "احفظ التقييم"));
  await new Promise(r => setTimeout(r, 4500));
  console.log("after:", await p.evaluate(() => { const m = document.body.innerText.match(/التقييم[\s\S]{0,160}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await toRating(p);
  await shot("rating-2-saved.png");
  await b.close();
})();
