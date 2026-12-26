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
  const before = await p.evaluate(() => document.body.innerText.includes("المكان اللي تحت الدبوس"));
  await p.screenshot({ path: "/downloads/banner-open.png" });
  const closed = await p.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => (x.getAttribute("aria-label") || "").includes("اقفل البانر"));
    if (!el) return "no-close-button";
    el.click();
    return "clicked";
  });
  await sleep(1500);
  const after = await p.evaluate(() => ({
    panel: document.body.innerText.includes("المكان اللي تحت الدبوس"),
    pill: document.body.innerText.includes("اعرض البانر"),
  }));
  await p.screenshot({ path: "/downloads/banner-closed.png" });
  console.log("open:", before, "close:", closed, "after:", JSON.stringify(after));

  await p.goto(BASE + "/login", { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000031"); await p.type("#password", "Exec1Test!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  await p.goto(BASE + "/offers", { waitUntil: "networkidle2" }); await sleep(2500);
  console.log("OFFERS:", await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 300)));
  await p.screenshot({ path: "/downloads/offers-page.png" });
  await b.close();
})();
