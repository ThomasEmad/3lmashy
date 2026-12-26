const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function pickPlace(page, query) {
  await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("حدد على الخريطة"));
    if (b) b.click();
  });
  await sleep(3500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes("مش لاقي المكان"));
    if (b) b.click();
  });
  await sleep(1200);
  const input = await page.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (input) { await input.type(query); await page.keyboard.press("Enter"); }
  await sleep(3500);
  await page.evaluate(() => { const b = document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes("أكد المكان"));
    if (b) b.click();
  });
  await sleep(2000);
}

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,160)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" });
  await sleep(3000);
  await p.type("#title", "شنطة من الدقي للمعادي");

  // pickup
  await p.evaluate(() => { const btns=[...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة")); if (btns[0]) btns[0].click(); });
  await sleep(3500);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if (b) b.click(); });
  await sleep(1200);
  let input = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (input) { await input.type("الدقي"); await p.keyboard.press("Enter"); }
  await sleep(3500);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2500);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if (b) b.click(); });
  await sleep(2000);

  // destination
  const beforeDest = await p.evaluate(() => [...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة")).length);
  console.log("map buttons before destination:", beforeDest);
  await p.evaluate(() => { const btns=[...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة")); const b = btns[btns.length-1]; if (b) { b.scrollIntoView({block:"center"}); b.click(); } });
  await sleep(3500);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if (b) b.click(); });
  await sleep(1200);
  input = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (input) { await input.type("المهندسين"); await p.keyboard.press("Enter"); }
  await sleep(3500);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2500);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if (b) b.click(); });
  await sleep(2000);
  console.log("pins set:", await p.evaluate(() => document.body.innerText.includes("لسه محددتش المكان")));

  // weight + size
  await p.evaluate(() => { const el=document.querySelector("#weight"); if (el) { el.scrollIntoView({block:"center"}); } });
  const w = await p.$("#weight");
  if (w) await w.type("8");
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="كبير"); if (b) b.click(); });
  await sleep(3000);

  const state = await p.evaluate(() => {
    const m = document.body.innerText.match(/السعر المقترح[\s\S]{0,300}/);
    return m ? m[0].replace(/\n/g, " | ") : "NO SUGGESTION";
  });
  console.log("suggestion:", state);
  await p.evaluate(() => { const el=[...document.querySelectorAll("p")].find(x=>(x.textContent||"").includes("السعر المقترح")); if (el) el.scrollIntoView({block:"center"}); });
  await sleep(800);
  await p.screenshot({ path: "/downloads/pricing-1-suggestion.png" });
  console.log("shot pricing-1");

  // use the suggestion, then type our own number
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("استخدم السعر المقترح")); if (b) b.click(); });
  await sleep(1500);
  const afterUse = await p.evaluate(() => document.querySelector("#budget")?.value ?? null);
  console.log("budget after using suggestion:", afterUse);
  await p.evaluate(() => { const el=document.querySelector("#budget"); if (el) { el.scrollIntoView({block:"center"}); el.focus(); el.select(); } });
  const bud = await p.$("#budget");
  await bud.type("95");
  await sleep(2500);
  const afterEdit = await p.evaluate(() => document.querySelector("#budget")?.value ?? null);
  console.log("budget after typing my own:", afterEdit);
  await p.screenshot({ path: "/downloads/pricing-2-edited.png" });
  console.log("shot pricing-2");
  await b.close();
})();
