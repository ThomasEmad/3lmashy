const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, CODE = process.env.OTP_CODE, BASE = "https://3lmashy.vercel.app";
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
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,300)));
  const shot = async (n) => { await new Promise(r=>setTimeout(r,800)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };

  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("open delivery:", await clickByText(p, "سلّمت"));
  await new Promise(r => setTimeout(r, 1200));
  const input = await p.$('input[inputmode="numeric"]');
  await input.type(CODE, { delay: 20 });
  await clickByText(p, "تأكيد");
  await new Promise(r => setTimeout(r, 4500));
  const body = await p.evaluate(() => document.body.innerText.slice(0, 200).replace(/\n/g, " | "));
  console.log("executor after:", body.includes("Application error") ? "CRASH" : body);
  await p.evaluate(() => window.scrollTo(0,0));
  await shot("hcode-5-executor-delivered.png");

  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("customer buttons:", await p.evaluate(() => [...document.querySelectorAll("button")].map(x=>x.textContent.trim()).join(" / ")));
  await shot("hcode-6-customer-delivered.png");
  console.log("complete:", await clickByText(p, "استلمت المشوار"));
  await new Promise(r => setTimeout(r, 4000));
  console.log("after complete:", await p.evaluate(() => document.body.innerText.split("\n").slice(0,8).join(" | ")));
  await p.evaluate(() => window.scrollTo(0,0));
  await shot("hcode-7-customer-completed.png");
  await b.close();
})();
