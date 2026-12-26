const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID;
const CODE = process.env.OTP_CODE;

async function login(p, phone, password) {
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 10 });
  await p.type('input[type="password"]', password, { delay: 10 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 2000));
}
const clickByText = (p, txt) => p.evaluate((t) => {
  const b = [...document.querySelectorAll("button")].find(x => (x.textContent||"").includes(t));
  if (b) b.click(); return !!b;
}, txt);

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  let p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`https://3lmashy.vercel.app/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  console.log("clicked code btn:", await clickByText(p, "وريني الكود"));
  await new Promise(r => setTimeout(r, 3000));
  console.log("codes on customer page:", await p.evaluate(() => (document.body.innerText.match(/\b\d{6}\b/g)||[]).join(",")));
  await p.screenshot({ path: "/downloads/handover-1-customer-code.png" });
  await p.close();

  p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`https://3lmashy.vercel.app/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  console.log("clicked pickup btn:", await clickByText(p, "استلمت"));
  await new Promise(r => setTimeout(r, 1500));
  const input = await p.$('input[placeholder="123456"], input[inputmode="numeric"]');
  if (!input) { console.log("NO INPUT; body:", await p.evaluate(()=>document.body.innerText.slice(0,500))); await b.close(); return; }
  await input.type("000000", { delay: 20 });
  console.log("submit wrong:", await clickByText(p, "تأكيد"));
  await new Promise(r => setTimeout(r, 3500));
  console.log("WRONG:\n" + await p.evaluate(() => document.body.innerText.slice(0, 500)));
  await p.screenshot({ path: "/downloads/handover-2-wrong-code.png" });

  await p.evaluate(() => { const i = document.querySelector('input[placeholder="123456"], input[inputmode="numeric"]'); if (i) { i.select(); } });
  await input.type(CODE, { delay: 20 });
  console.log("submit right:", await clickByText(p, "تأكيد"));
  await new Promise(r => setTimeout(r, 4500));
  console.log("RIGHT:\n" + await p.evaluate(() => document.body.innerText.slice(0, 500)));
  await p.screenshot({ path: "/downloads/handover-3-picked-up.png" });
  await b.close();
})();
