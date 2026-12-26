const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID;
const BASE = "https://3lmashy.vercel.app";

async function login(p, phone, password) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 8 });
  await p.type('input[type="password"]', password, { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
}
const clickByText = (p, txt) => p.evaluate((t) => {
  const b = [...document.querySelectorAll("button")].find(x => (x.textContent||"").includes(t));
  if (b) { b.scrollIntoView({block:"center"}); b.click(); } return !!b;
}, txt);
const scrollTo = (p, needle) => p.evaluate((n) => {
  const el = [...document.querySelectorAll("p,div")].find(x => x.children.length === 0 && (x.textContent||"").includes(n));
  if (el) { el.scrollIntoView({block:"center"}); return true; } return false;
}, needle);
const readCode = (p) => p.evaluate(() => {
  const el = [...document.querySelectorAll("p")].find(x => /^\d{6}$/.test((x.textContent||"").trim()));
  return el ? el.textContent.trim() : null;
});

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const shot = async (name) => { await new Promise(r=>setTimeout(r,700)); await p.screenshot({ path: `/downloads/${name}` }); console.log("shot", name); };
  let p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  // 1. customer sees the pickup code
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("show code:", await clickByText(p, "وريني الكود"));
  await new Promise(r => setTimeout(r, 2500));
  const pickupCode = await readCode(p);
  console.log("pickup code on screen:", pickupCode);
  await scrollTo(p, pickupCode || "كود الاستلام");
  await shot("handover-4-customer-code.png");

  // 2. executor types it wrong, then right
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("open pickup field:", await clickByText(p, "استلمت الحاجة"));
  await new Promise(r => setTimeout(r, 1200));
  let input = await p.$('input[inputmode="numeric"]');
  await input.type("000000", { delay: 20 });
  console.log("submit wrong:", await clickByText(p, "تأكيد"));
  await new Promise(r => setTimeout(r, 3000));
  console.log("error line:", await p.evaluate(() => { const a=document.querySelector('[role="alert"], .text-red-700'); return a ? a.textContent : (document.body.innerText.match(/الكود[^\n]*/g)||[]).join(" | "); }));
  await scrollTo(p, "الكود مش صح");
  await shot("handover-5-wrong-code.png");

  await p.evaluate(() => { const i=document.querySelector('input[inputmode="numeric"]'); if (i) i.select(); });
  input = await p.$('input[inputmode="numeric"]');
  await input.type(pickupCode, { delay: 20 });
  console.log("submit right:", await clickByText(p, "تأكيد"));
  await new Promise(r => setTimeout(r, 4000));
  console.log("after pickup:", await p.evaluate(() => (document.body.innerText.match(/في السكة للتسليم|اتسلّم من العميل|استلمت الحاجة/)||[]).join(" | ")));
  await shot("handover-6-picked-up.png");

  // 3. customer sees the delivery code
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("show delivery code:", await clickByText(p, "وريني الكود"));
  await new Promise(r => setTimeout(r, 2500));
  const deliveryCode = await readCode(p);
  console.log("delivery code on screen:", deliveryCode);
  await scrollTo(p, deliveryCode || "كود التسليم");
  await shot("handover-7-delivery-code.png");

  // 4. executor delivers
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("open delivery field:", await clickByText(p, "سلّمت"));
  await new Promise(r => setTimeout(r, 1200));
  input = await p.$('input[inputmode="numeric"]');
  if (!input) { console.log("no delivery input"); } else {
    await input.type(deliveryCode, { delay: 20 });
    console.log("submit delivery:", await clickByText(p, "تأكيد"));
    await new Promise(r => setTimeout(r, 4000));
    console.log("after delivery:", await p.evaluate(() => (document.body.innerText.match(/وصل|اتسلّم|تم التسليم|استلمت المشوار/)||[]).join(" | ")));
    await shot("handover-8-delivered.png");
  }

  // 5. customer closes the loop
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("customer sees:", await p.evaluate(() => (document.body.innerText.match(/وصل|استلمت المشوار|تم التسليم|مكتمل/)||[]).join(" | ")));
  await shot("handover-9-customer-done.png");
  await b.close();
})();
