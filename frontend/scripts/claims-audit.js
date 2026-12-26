const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "domcontentloaded", timeout: 45000 });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3500);
  await p.goto("https://3lmashy.vercel.app/tasks", { waitUntil: "domcontentloaded", timeout: 45000 }); await sleep(2500);
  console.log("TASKS:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 700)));
  await p.screenshot({ path: "/downloads/audit-tasks.png" });
  await p.goto("https://3lmashy.vercel.app/tasks?q=%D8%B4%D9%86%D8%B7%D8%A9&sort=budget_desc", { waitUntil: "domcontentloaded", timeout: 45000 }); await sleep(2500);
  console.log("FILTERED:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 500)));
  await p.screenshot({ path: "/downloads/audit-filtered.png" });
  await b.close();
})();
