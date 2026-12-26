const puppeteer = require("puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:3001";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function login(b, phone, password) {
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "domcontentloaded", timeout: 40000 });
  await p.type("#phone", phone); await p.type("#password", password);
  await p.click("button[type=submit]"); await sleep(3500);
  return p;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const customer = await login(b, "01000000021", "MashyTest!2026");
  await customer.goto(`${BASE}/tasks`, { waitUntil: "domcontentloaded", timeout: 40000 }); await sleep(2500);
  console.log("CUSTOMER LIST:", await customer.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 420)));
  await customer.screenshot({ path: "/downloads/name-1-customer-list.png" });

  const executor = await login(b, "01000000031", "Exec1Test!2026");
  await executor.goto(`${BASE}/available`, { waitUntil: "domcontentloaded", timeout: 40000 }); await sleep(2500);
  console.log("EXEC LIST:", await executor.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 320)));
  await executor.screenshot({ path: "/downloads/name-2-executor-list.png" });
  await b.close();
})();
