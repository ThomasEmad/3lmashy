const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
async function login(b, phone, pass) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,200)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", pass);
  await p.click("button[type=submit]"); await sleep(3500);
  return p;
}
async function state(p) {
  await p.reload({ waitUntil: "networkidle2" }); await sleep(2000);
  return await p.evaluate(() => {
    const chip = document.body.innerText.match(/^(منشور|يستقبل عروض|اتقبل|رايح يستلم|استلم|في الطريق|اتسلّم|خلص|نزاع|ملغي|مسودة)$/m)?.[0];
    const buttons = [...document.querySelectorAll("button")].map(x=>x.textContent.trim()).filter(t=>t && t.length < 30);
    const code = document.body.innerText.match(/\b\d{6}\b/)?.[0] ?? null;
    const codes = [...document.body.innerText.matchAll(/\b(\d{6})\b/g)].map(m=>m[1]);
    return { chip, buttons, codes };
  });
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const c = await login(b, "01000000021", "MashyTest!2026");
  const e = await login(b, "01000000031", "Exec1Test!2026");
  await c.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2000);
  await e.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2000);
  for (let step = 0; step < 6; step++) {
    const cs = await state(c), es = await state(e);
    console.log(`STEP ${step} customer chip=${cs.chip} codes=${JSON.stringify(cs.codes)} buttons=${JSON.stringify(cs.buttons.slice(0,10))}`);
    console.log(`        exec chip=${es.chip} buttons=${JSON.stringify(es.buttons.slice(0,10))}`);
    if (cs.chip === "خلص" || es.chip === "خلص") break;
    // executor advances first when it has a transition button
    const advance = ["رايح أستلم", "استلمت", "في الطريق", "سلّمت", "ابدأ المشوار", "تأكيد الاستلام", "تأكيد التسليم"];
    let acted = false;
    for (const label of advance) {
      if (es.buttons.some(t => t.includes(label))) {
        await e.evaluate((label) => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes(label)); if (b) { b.scrollIntoView({block:"center"}); b.click(); } }, label);
        console.log(`   exec clicked: ${label}`);
        acted = true; await sleep(3500); break;
      }
    }
    if (acted) { await e.screenshot({ path: `/downloads/walk-h-${step}-exec.png`, fullPage: true }); continue; }
    for (const label of advance) {
      if (cs.buttons.some(t => t.includes(label))) {
        await c.evaluate((label) => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes(label)); if (b) { b.scrollIntoView({block:"center"}); b.click(); } }, label);
        console.log(`   customer clicked: ${label}`);
        acted = true; await sleep(3500); break;
      }
    }
    if (!acted) { console.log("   NO TRANSITION BUTTON FOUND"); await c.screenshot({ path: "/downloads/walk-h-stuck-customer.png", fullPage: true }); await e.screenshot({ path: "/downloads/walk-h-stuck-exec.png", fullPage: true }); break; }
  }
  await b.close();
})();
