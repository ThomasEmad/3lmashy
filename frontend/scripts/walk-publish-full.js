const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,180)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" }); await sleep(2500);
  await p.type("#title", "مشوار بكرة من البيت");

  // pickup from a saved place
  const chip = await p.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find(x => x.textContent.trim() === "البيت");
    if (b) { b.scrollIntoView({block:"center"}); b.click(); return true; }
    return false;
  });
  console.log("pickup from saved place:", chip);
  await sleep(1200);

  // destination through the map picker
  await p.evaluate(() => { const btns=[...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة")); const b=btns[btns.length-1]; if (b) { b.scrollIntoView({block:"center"}); b.click(); } });
  await sleep(3200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if (b) b.click(); });
  await sleep(1100);
  const input = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  await input.type("المهندسين"); await p.keyboard.press("Enter"); await sleep(3800);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2300);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if (b) b.click(); });
  await sleep(2000);

  // weight + size
  await p.evaluate(() => { const el=document.querySelector("#weight"); if (el) el.scrollIntoView({block:"center"}); });
  const w = await p.$("#weight"); await w.click({clickCount:3}); await w.type("8");
  await p.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="متوسط"); if (btn) btn.click(); });
  await sleep(1500);

  // schedule for tomorrow
  const dayValue = await p.evaluate(() => {
    const s = document.querySelector("#scheduled-date");
    if (!s) return null;
    s.selectedIndex = 2; // "غدًا"
    s.dispatchEvent(new Event("change", { bubbles: true }));
    return s.options[2]?.textContent ?? null;
  });
  console.log("schedule set to:", dayValue);
  await sleep(3500);

  // item description (required for delivery)
  const item = await p.$("#item_description");
  if (item) { await item.click(); await item.type("شنطة هدوم"); }

  const card = await p.evaluate(() => document.body.innerText.match(/السعر المقترح[\s\S]{0,120}/)?.[0].replace(/\n/g," | ") ?? "no suggestion");
  console.log("CARD:", card);
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("استخدم السعر المقترح")); if (b) b.click(); });
  await sleep(1200);
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="انشر المشوار"); if (b) { b.scrollIntoView({block:"center"}); b.click(); } });
  await sleep(6000);
  console.log("URL:", p.url());
  const page = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 700));
  console.log("TASK:", page);
  await p.screenshot({ path: "/downloads/walk-publish-full.png", fullPage: true });
  await b.close();
})();
