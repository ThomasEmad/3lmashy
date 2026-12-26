const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "domcontentloaded", timeout: 45000 });
  await p.type("#phone","01000000032"); await p.type("#password","Exec2Test!2026");
  await p.click("button[type=submit]"); await sleep(3500);
  await p.goto("https://3lmashy.vercel.app/available", { waitUntil: "domcontentloaded", timeout: 45000 }); await sleep(2500);
  console.log("AVAILABLE:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 600)));
  await p.screenshot({ path: "/downloads/audit-available.png" });
  await p.goto("https://3lmashy.vercel.app/available?q=%D8%B4%D9%86%D8%B7%D8%A9&sort=budget_desc", { waitUntil: "domcontentloaded", timeout: 45000 }); await sleep(2500);
  console.log("FILTERED:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 400)));
  await p.screenshot({ path: "/downloads/audit-available-filtered.png" });
  await b.close();
})();
