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
const labels = (p) => p.evaluate(() => [...document.querySelectorAll("button")].map(b => (b.textContent||"").trim()));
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
  let p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const shot = async (n) => { await new Promise(r=>setTimeout(r,700)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  // executor moves to IN_TRANSIT
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("executor buttons:", (await labels(p)).join(" / "));
  console.log("to transit:", await clickByText(p, "في السكة للتسليم"));
  await new Promise(r => setTimeout(r, 3500));
  await shot("handover-7-executor-in-transit.png");

  // customer reads the delivery code
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("customer buttons:", (await labels(p)).join(" / "));
  console.log("show code:", await clickByText(p, "وريني الكود"));
  await new Promise(r => setTimeout(r, 2500));
  const code = await readCode(p);
  console.log("delivery code on screen:", code);
  await scrollTo(p, code || "كود التسليم");
  await shot("handover-8-customer-delivery-code.png");

  // executor types it
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("open delivery field:", await clickByText(p, "سلّمت"));
  await new Promise(r => setTimeout(r, 1200));
  const input = await p.$('input[inputmode="numeric"]');
  if (input && code) {
    await input.type(code, { delay: 20 });
    console.log("submit:", await clickByText(p, "تأكيد"));
    await new Promise(r => setTimeout(r, 4000));
    console.log("executor now sees:", await p.evaluate(() => document.body.innerText.split("\n").slice(0,10).join(" | ")));
    await shot("handover-9-delivered.png");
  } else { console.log("no input or no code", !!input, code); }

  // customer closes it
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("customer buttons:", (await labels(p)).join(" / "));
  await shot("handover-10-customer-delivered.png");
  await b.close();
})();
