const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const shot = async (n) => { await new Promise(r=>setTimeout(r,800)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', "01000000032", { delay: 8 });
  await p.type('input[type="password"]', "Exec2Test!2026", { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").includes("قيّم")); if (btn) { btn.scrollIntoView({block:"center"}); btn.click(); } });
  await new Promise(r => setTimeout(r, 1200));
  const ta = await p.$('textarea[placeholder="حاجة تحب تقولها (اختياري)"]');
  if (!ta) { console.log("NO RATING TEXTAREA"); await b.close(); return; }
  await ta.type("صاحب المشوار كان واضح ومحدد، والاستلام مشي بسهولة.", { delay: 5 });
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").trim()==="4"); if (btn) btn.click(); });
  await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("التقييم")); if (el) el.scrollIntoView({block:"center"}); });
  await shot("rating-3-exec-form.png");
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").includes("احفظ التقييم")); if (btn) btn.click(); });
  await new Promise(r => setTimeout(r, 4500));
  console.log("exec after:", await p.evaluate(() => { const m = document.body.innerText.match(/التقييم[\s\S]{0,150}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("التقييم")); if (el) el.scrollIntoView({block:"center"}); });
  await shot("rating-4-exec-saved.png");
  await b.close();
})();
