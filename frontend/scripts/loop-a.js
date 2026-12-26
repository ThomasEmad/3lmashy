const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
async function login(p, phone, pw) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 8 });
  await p.type('input[type="password"]', pw, { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
}
const clickByText = (p, t) => p.evaluate((x) => {
  const b = [...document.querySelectorAll("button")].find(y => (y.textContent||"").includes(x));
  if (b) { b.scrollIntoView({block:"center"}); b.click(); } return !!b;
}, t);
const readCode = (p) => p.evaluate(() => {
  const el = [...document.querySelectorAll("p")].find(x => /^\d{6}$/.test((x.textContent||"").trim()));
  return el ? el.textContent.trim() : null;
});
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const shot = async (n) => { await new Promise(r=>setTimeout(r,800)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  await clickByText(p, "وريني الكود");
  await new Promise(r => setTimeout(r, 2500));
  const code = await readCode(p);
  console.log("pickup code:", code);
  await p.evaluate((c) => {
    const el = [...document.querySelectorAll("p")].find(x => (x.textContent||"").trim() === c);
    if (el) el.scrollIntoView({block:"center"});
  }, code || "");
  await shot("hcode-1-customer-pickup.png");

  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  await clickByText(p, "استلمت الحاجة");
  await new Promise(r => setTimeout(r, 1200));
  const input = await p.$('input[inputmode="numeric"]');
  await input.type(code, { delay: 20 });
  await clickByText(p, "تأكيد");
  await new Promise(r => setTimeout(r, 4000));
  console.log("executor page:", await p.evaluate(() => document.body.innerText.split("\n").slice(0,6).join(" | ")));
  await p.evaluate(() => window.scrollTo(0,0));
  await shot("hcode-2-executor-picked.png");
  await b.close();
})();
