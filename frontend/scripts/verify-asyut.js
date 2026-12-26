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
  await sleep(9000);
  const strip = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").match(/\d+ طلب على الخريطة[^|]*|[^|]*طلب في \d+ كم[^|]*/g));
  console.log("STRIP:", JSON.stringify(strip));
  await p.screenshot({ path: "/downloads/asyut-live-map.png" });
  await p.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "لستة");
    el?.click();
  });
  await sleep(3000);
  console.log("LIST:", await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 420)));
  await p.screenshot({ path: "/downloads/asyut-live-list.png" });
  await b.close();
})();
