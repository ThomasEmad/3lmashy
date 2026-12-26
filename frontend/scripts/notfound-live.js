const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/this-page-does-not-exist", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(2000);
  console.log("TEXT:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 300)));
  await p.screenshot({ path: "/downloads/notfound-ar.png" });
  await b.close();
})();
