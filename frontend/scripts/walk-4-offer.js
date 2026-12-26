const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
async function login(b, phone, pass) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,160)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", pass);
  await p.click("button[type=submit]"); await sleep(4000);
  return p;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  // executor
  const e = await login(b, "01000000031", "Exec1Test!2026");
  await e.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2500);
  const canOffer = await e.evaluate(() => document.body.innerText.includes("سعرك (ج.م)"));
  console.log("exec sees offer form:", canOffer);
  if (canOffer) {
    const price = await e.$('form input[inputmode="decimal"]');
    await price.click(); await price.type("65");
    const eta = await e.$('form select');
    if (eta) await eta.select("30");
    await e.screenshot({ path: "/downloads/walk-7-offer-form.png" });
    const sent = await e.evaluate(() => { const btn=[...document.querySelectorAll("button")].find(x=>/ابعت العرض|حدّث عرضي/.test(x.textContent)); if (btn) { btn.click(); return true; } return false; });
    console.log("offer submit clicked:", sent);
    await sleep(4000);
    const after = await e.evaluate(() => document.body.innerText.match(/عرضك الحالي[\s\S]{0,120}/)?.[0].replace(/\n/g," | ") ?? "NO OFFER BLOCK");
    console.log("EXEC AFTER:", after);
    await e.screenshot({ path: "/downloads/walk-8-offer-sent.png", fullPage: true });
  }
  // customer
  const c = await login(b, "01000000021", "MashyTest!2026");
  await c.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(3000);
  const rows = await c.evaluate(() => document.body.innerText.match(/العروض[\s\S]{0,600}/)?.[0].replace(/\n/g," | ") ?? "NO OFFERS SECTION");
  console.log("CUSTOMER OFFERS:", rows.slice(0, 700));
  await c.screenshot({ path: "/downloads/walk-9-customer-offers.png", fullPage: true });
  await b.close();
})();
