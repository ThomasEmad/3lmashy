const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  for (const [name, path] of [["home-stranger", "/"], ["login", "/login"], ["register", "/register"]]) {
    await p.goto(`${BASE}${path}`, { waitUntil: "networkidle2" });
    await sleep(2500);
    const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 420));
    console.log(`== ${name}:`, text);
    await p.screenshot({ path: `/downloads/ux-${name}.png`, fullPage: true });
  }
  await b.close();
})();
