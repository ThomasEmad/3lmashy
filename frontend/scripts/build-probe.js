const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto("https://3lmashy.vercel.app/tasks/new", { waitUntil: "networkidle2" }); await sleep(2000);
  const w = await p.$("#weight"); await w.click({clickCount:3}); await w.type("8"); await sleep(1200);
  const hint = await p.evaluate(() => document.body.innerText.match(/الوزن ده[^\n]*/)?.[0] ?? "no hint");
  console.log("HINT:", hint);
  // the built JS bundle also carries the new string; check via a fetch of the page's scripts
  await b.close();
})();
