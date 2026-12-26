const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function login(b, phone, password) {
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", password);
  await p.click("button[type=submit]"); await sleep(3000);
  return p;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const customer = await login(b, "01000000021", "MashyTest!2026");
  await customer.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2" }); await sleep(3000);
  const top = await customer.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 700));
  console.log("CUSTOMER TOP:", top);
  await customer.screenshot({ path: "/downloads/nextstep-1-customer.png" });

  // second nudge, now that the quarter of an hour has passed
  const executor = await login(b, "01000000031", "Exec1Test!2026");
  await executor.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2" }); await sleep(2500);
  const btn = await executor.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="العميل مش بيرد"); if(b){b.click(); return true;} return false; });
  console.log("nudge button present:", btn);
  await sleep(3000);
  const sent = await executor.evaluate(() => document.body.innerText.match(/بلّغت صاحب المشوار[\s\S]{0,60}/)?.[0].replace(/\n/g," | ") ?? "no sent text");
  console.log("EXEC:", sent);

  await customer.goto(`${BASE}/notifications`, { waitUntil: "networkidle2" }); await sleep(2000);
  const n = await customer.evaluate(() => document.body.innerText.match(/المنفّذ مش لاقي رد منك[\s\S]{0,170}/)?.[0].replace(/\n/g," | ") ?? "none");
  console.log("NOTIF:", n);
  await customer.screenshot({ path: "/downloads/nextstep-2-notification.png" });
  await b.close();
})();
