const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
const wrongFirst = process.argv[3] === "wrong";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const mk = async (phone, pass) => {
    const p = await b.newPage();
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
    await p.type("#phone", phone); await p.type("#password", pass);
    await p.click("button[type=submit]"); await sleep(3000);
    await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2000);
    return p;
  };
  const c = await mk("01000000021", "MashyTest!2026");
  const shown = await c.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("وريني الكود")); if (b) { b.scrollIntoView({block:"center"}); b.click(); return true; } return false; });
  console.log("customer revealed code:", shown);
  await sleep(2500);
  const code = await c.evaluate(() => [...document.body.innerText.matchAll(/\b(\d{6})\b/g)].map(m=>m[1])[0] ?? null);
  console.log("CODE:", code);
  await c.screenshot({ path: "/downloads/walk-code-customer.png", fullPage: true });

  const e = await mk("01000000031", "Exec1Test!2026");
  const LABEL = process.env.PICK || "استلمت الحاجة";
  const opened = await e.evaluate((label) => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes(label)); if (b) { b.scrollIntoView({block:"center"}); b.click(); return true; } return false; }, LABEL);
  console.log("exec opened pickup confirm:", opened);
  await sleep(2500);
  const inputs = await e.evaluate(() => [...document.querySelectorAll("input")].map(x=>({id:x.id, ph:x.placeholder, type:x.type})));
  console.log("EXEC INPUTS:", JSON.stringify(inputs));
  if (wrongFirst) {
    const inp = await e.$('input[inputmode="numeric"]') || await e.$('input[placeholder*="كود"]') || await e.$('input');
    if (inp) { await inp.click(); await inp.type("111111"); }
    await e.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>/تأكيد|أكد|استلمت/.test(x.textContent)); if (b) b.click(); });
    await sleep(3500);
    const err = await e.evaluate(() => document.body.innerText.match(/الكود[^|]{0,80}/)?.[0] ?? "(no code error text)");
    console.log("WRONG CODE RESULT:", err);
    await e.screenshot({ path: "/downloads/walk-code-wrong.png", fullPage: true });
    const inp2 = await e.$('input[inputmode="numeric"]') || await e.$('input');
    if (inp2) { await inp2.click({clickCount:3}); await inp2.type(code); }
  } else {
    const inp = await e.$('input[inputmode="numeric"]') || await e.$('input');
    if (inp) { await inp.click(); await inp.type(code); }
  }
  await e.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>/تأكيد|أكد|استلمت/.test(x.textContent)); if (b) b.click(); });
  await sleep(4000);
  const after = await e.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 420));
  console.log("EXEC AFTER CODE:", after);
  await e.screenshot({ path: "/downloads/walk-code-accepted.png", fullPage: true });
  await b.close();
})();
