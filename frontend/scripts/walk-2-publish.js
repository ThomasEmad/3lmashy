const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function pickPlace(p, which, q) {
  await p.evaluate((which) => {
    const btns = [...document.querySelectorAll("button")].filter((x) => x.textContent.includes("حدد على الخريطة"));
    const b = which === "pickup" ? btns[0] : btns[btns.length - 1];
    if (b) { b.scrollIntoView({ block: "center" }); b.click(); }
  }, which);
  await sleep(3200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if (b) b.click(); });
  await sleep(1100);
  const input = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  await input.type(q); await p.keyboard.press("Enter"); await sleep(3800);
  const first = await p.evaluate(() => { const li = document.querySelector('[role="dialog"] li button'); return li ? li.textContent.trim().slice(0,70) : null; });
  console.log("place", q, "->", first);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2300);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if (b) b.click(); });
  await sleep(2000);
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,200)));
  const t0 = Date.now();
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  console.log("login ms:", Date.now() - t0, "url:", p.url());
  const t1 = Date.now();
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" }); await sleep(2500);
  console.log("new task ms:", Date.now() - t1);
  const fields = await p.evaluate(() => [...document.querySelectorAll("input,select,textarea")].map(x => ({ id: x.id, required: x.required, type: x.type })));
  console.log("FORM FIELDS:", JSON.stringify(fields));
  await p.screenshot({ path: "/downloads/walk-3-newtask-top.png" });

  await p.type("#title", "شنطة 25 كيلو من الدقي للمهندسين");
  await pickPlace(p, "pickup", "الدقي");
  await pickPlace(p, "destination", "المهندسين");
  await p.evaluate(() => { const el=document.querySelector("#weight"); if (el) el.scrollIntoView({block:"center"}); });
  const w = await p.$("#weight"); await w.click({clickCount:3}); await w.type("25");
  await sleep(1200);
  const item = await p.$("#item_description");
  console.log("item_description visible:", Boolean(item));
  if (item) { await item.click(); await item.type("شنطة هدوم فيها كتب"); }
  const customFlag = await p.evaluate(() => document.body.innerText.includes("طلب مخصص"));
  console.log("custom alert shown at 25 kg:", customFlag);
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="متوسط"); if (btn) btn.click(); });
  await sleep(3500);
  const card = await p.evaluate(() => { const m = document.body.innerText.match(/(السعر المقترح|السعر بالاتفاق)[\s\S]{0,220}/); return m ? m[0].replace(/\n/g," | ") : "NO CARD"; });
  console.log("CARD:", card);
  await p.evaluate(() => { const el=[...document.querySelectorAll("p,div,span")].find(x=>/السعر المقترح|السعر بالاتفاق/.test(x.textContent||"") && (x.textContent||"").length<200); if (el) el.scrollIntoView({block:"center"}); });
  await sleep(700);
  await p.screenshot({ path: "/downloads/walk-4-newtask-price.png" });

  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("استخدم السعر المقترح")); if (b) b.click(); });
  await sleep(1500);
  const budget = await p.evaluate(() => document.querySelector("#budget")?.value ?? null);
  console.log("budget:", budget);
  const submit = await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="انشر المشوار"); if (b) { b.scrollIntoView({block:"center"}); b.click(); return true; } return false; });
  console.log("submit clicked:", submit);
  await sleep(6000);
  console.log("after submit url:", p.url());
  const page = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0,900));
  console.log("TASK PAGE:", page);
  await p.screenshot({ path: "/downloads/walk-5-after-publish.png", fullPage: true });
  await b.close();
})();
