const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [pickupQ, destQ, weight, sizeLabel] = process.argv.slice(2);
async function openPicker(page, which) {
  await page.evaluate((which) => {
    const btns = [...document.querySelectorAll("button")].filter((x) => x.textContent.includes("حدد على الخريطة"));
    const b = which === "pickup" ? btns[0] : btns[btns.length - 1];
    if (b) { b.scrollIntoView({ block: "center" }); b.click(); }
  }, which);
  await sleep(3200);
  await page.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if (b) b.click(); });
  await sleep(1100);
}
async function searchPlace(page, q) {
  const input = await page.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  await input.type(q); await page.keyboard.press("Enter"); await sleep(3800);
  await page.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if (b) b.click(); });
  await sleep(2300);
  await page.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if (b) b.click(); });
  await sleep(2000);
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("response", async (r) => {
    if (r.url().includes("/pricing/suggestion/")) {
      let body = ""; try { body = await r.text(); } catch (e) { body = "unreadable"; }
      console.log("REQ", decodeURIComponent(r.url()));
      console.log("RES", body.slice(0, 400));
    }
  });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" }); await sleep(3000);
  await p.type("#title", `شنطة من ${pickupQ} لـ${destQ}`);
  await openPicker(p, "pickup"); await searchPlace(p, pickupQ);
  await openPicker(p, "destination"); await searchPlace(p, destQ);
  await p.evaluate(() => { const el=document.querySelector("#weight"); if (el) el.scrollIntoView({block:"center"}); });
  const w = await p.$("#weight"); if (w && weight) { await w.click({clickCount:3}); await w.type(weight); }
  await p.evaluate((s)=>{ const btn=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()===s); if (btn) btn.click(); }, sizeLabel);
  await sleep(4500);
  await b.close();
})();
