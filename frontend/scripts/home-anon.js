const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const errors = [];
  p.on("pageerror", e => errors.push(String(e).slice(0,120)));
  await p.goto("https://3lmashy.vercel.app/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(2500);
  console.log("TEXT:", await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 900)));
  console.log("ERRORS:", errors.join(" ;; ") || "none");
  await p.screenshot({ path: "/downloads/home-anon.png" });
  await p.evaluate(() => window.scrollTo(0, 900)); await sleep(1200);
  await p.screenshot({ path: "/downloads/home-anon-2.png" });
  await b.close();
})();
