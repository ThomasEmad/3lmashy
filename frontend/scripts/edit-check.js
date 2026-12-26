const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,150)));
  p.on("response", async (r) => { if (r.url().includes("/edit/")) console.log("EDIT", r.status(), r.request().method()); });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/${process.env.TASK_ID || "22"}`, { waitUntil: "networkidle2" }); await sleep(2500);
  const has = await p.evaluate(() => document.body.innerText.includes("تقدر تعدّل المشوار"));
  console.log("edit card present:", has);
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="عدّل"); if (b) { b.scrollIntoView({block:"center"}); b.click(); } });
  await sleep(1200);
  const budget = await p.$("#edit-budget");
  if (budget) { await budget.click({clickCount:3}); await budget.type("95"); }
  await p.screenshot({ path: "/downloads/edit-1-form.png" });
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("احفظ التعديل")); if (b) b.click(); });
  await sleep(4000);
  const text = await p.evaluate(() => document.body.innerText.match(/الميزانية اللي حددها صاحب الطلب[\s\S]{0,60}/)?.[0].replace(/\n/g," | ") ?? "no header");
  console.log("HEADER AFTER:", text);
  await p.evaluate(() => { const el=[...document.querySelectorAll("p")].find(x=>x.textContent.includes("تقدر تعدّل المشوار")); if (el) el.scrollIntoView({block:"center"}); });
  await sleep(600);
  await p.screenshot({ path: "/downloads/edit-2-saved.png" });
  await b.close();
})();
