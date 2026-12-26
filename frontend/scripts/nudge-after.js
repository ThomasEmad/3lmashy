const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000031"); await p.type("#password","Exec1Test!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto("https://3lmashy.vercel.app/tasks/26", { waitUntil: "networkidle2" }); await sleep(2500);
  const txt = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 900));
  console.log("EXEC:", txt);
  await p.evaluate(() => { const el=[...document.querySelectorAll("p")].find(x=>x.textContent.includes("بلّغت صاحب المشوار")); if(el) el.scrollIntoView({block:"center"}); });
  await sleep(700);
  await p.screenshot({ path: "/downloads/noanswer-4-executor.png" });
  await b.close();
})();
