const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";

async function openCardOnTask(p, wantedPrice) {
  //: Open the map card for a specific pin, then press شوف تفاصيل الطلب.
  return p.evaluate((wantedPrice) => {
    const pins = [...document.querySelectorAll(".map-pin")];
    const target = pins.find((pin) => !wantedPrice || pin.textContent.includes(wantedPrice)) ?? pins[0];
    if (!target) return "no-pin";
    target.scrollIntoView({ block: "center" });
    const r = target.getBoundingClientRect();
    return JSON.stringify({ x: Math.round(r.x + r.width / 2), y: Math.round(r.top + 10) });
  }, wantedPrice);
}

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const ctx = await b.createBrowserContext();
  await ctx.overridePermissions(BASE, ["geolocation"]);
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3500);

  await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 25 });
  await p.goto(BASE + "/", { waitUntil: "domcontentloaded" });
  await sleep(8000);
  await p.evaluate(() => {
    const pins = [...document.querySelectorAll(".map-pin")];
    const target = pins.find((pin) => {
      const r = pin.getBoundingClientRect();
      return r.top > 140 && r.bottom < 620;
    }) ?? pins[0];
    target?.scrollIntoView({ block: "center" });
  });
  await sleep(1200);
  const spot = JSON.parse(await openCardOnTask(p, null));
  await p.touchscreen.tap(spot.x, spot.y);
  await sleep(2500);
  const cardOpen = await p.evaluate(() =>
    [...document.querySelectorAll("button")].some((x) => (x.textContent || "").includes("شوف تفاصيل الطلب")),
  );
  await p.screenshot({ path: "/downloads/details-1-card.png" });
  await p.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("شوف تفاصيل الطلب"));
    el?.click();
  });
  await sleep(4500);
  console.log("cardOpen:", cardOpen, "url:", p.url());
  console.log("PAGE:", await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 260)));
  await p.screenshot({ path: "/downloads/details-2-page.png" });
  await b.close();
})();
