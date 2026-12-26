const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const ctx = await b.createBrowserContext();
  await ctx.overridePermissions(BASE, ["geolocation"]);
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 25 });
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(8000);
  //: zoom in to the level where places appear
  await p.evaluate(() => {
    const zoomIn = [...document.querySelectorAll("a")].filter((a) => a.textContent.trim() === "+");
    zoomIn[0]?.click();
  });
  await sleep(1500);
  await p.evaluate(() => {
    const zoomIn = [...document.querySelectorAll("a")].filter((a) => a.textContent.trim() === "+");
    zoomIn[0]?.click();
  });
  await sleep(4000);
  const count = await p.evaluate(() => document.querySelectorAll(".map-place").length);
  console.log("place dots:", count);
  await p.screenshot({ path: "/downloads/places-layer.png" });
  await b.close();
})();
