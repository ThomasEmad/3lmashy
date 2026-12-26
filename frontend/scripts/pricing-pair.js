const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [pickupQ, destQ, out, weight, sizeLabel] = process.argv.slice(2);

async function openPicker(page, which) {
  await page.evaluate((which) => {
    const btns = [...document.querySelectorAll("button")].filter((x) => x.textContent.includes("حدد على الخريطة"));
    const b = which === "pickup" ? btns[0] : btns[btns.length - 1];
    if (b) { b.scrollIntoView({ block: "center" }); b.click(); }
  }, which);
  await sleep(3500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes("مش لاقي المكان"));
    if (b) b.click();
  });
  await sleep(1200);
}
async function searchPlace(page, q) {
  const input = await page.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (!input) { console.log("NO SEARCH INPUT"); return; }
  await input.type(q);
  await page.keyboard.press("Enter");
  await sleep(4000);
  const first = await page.evaluate(() => {
    const li = document.querySelector('[role="dialog"] li button');
    return li ? li.textContent.trim().slice(0, 80) : null;
  });
  console.log("first result for", q, "=>", first);
  await page.evaluate(() => { const b = document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2500);
  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes("أكد المكان"));
    if (b) b.click();
  });
  await sleep(2200);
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
  await p.type("#title", `شنطة من ${pickupQ} لـ${destQ}`);

  await openPicker(p, "pickup"); await searchPlace(p, pickupQ);
  await openPicker(p, "destination"); await searchPlace(p, destQ);
  console.log("pins:", await p.evaluate(() => document.body.innerText.includes("لسه محددتش المكان") ? "missing" : "set"));

  await p.evaluate(() => { const el = document.querySelector("#weight"); if (el) el.scrollIntoView({ block: "center" }); });
  const w = await p.$("#weight");
  if (w && weight) { await w.click({ clickCount: 3 }); await w.type(weight); }
  await p.evaluate((sizeLabel) => { const btn = [...document.querySelectorAll("button")].find((x) => x.textContent.trim() === sizeLabel); if (btn) btn.click(); }, sizeLabel);
  await sleep(4000);

  const state = await p.evaluate(() => {
    const m = document.body.innerText.match(/(السعر المقترح|السعر بالاتفاق)[\s\S]{0,260}/);
    return m ? m[0].replace(/\n/g, " | ") : "NO PRICE CARD FOUND";
  });
  console.log("card:", state);
  await p.evaluate(() => {
    const el = [...document.querySelectorAll("p,div,h3,span")].find((x) => /السعر المقترح|السعر بالاتفاق/.test(x.textContent || "") && (x.textContent || "").length < 200);
    if (el) el.scrollIntoView({ block: "center" });
  });
  await sleep(900);
  await p.screenshot({ path: out, fullPage: process.env.FULL === "1" });
  console.log("shot", out);
  await b.close();
})();
