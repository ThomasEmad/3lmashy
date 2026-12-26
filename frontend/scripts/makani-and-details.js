const puppeteer = require("puppeteer-core");
const BASE = process.env.SITE || "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const denyScript = (code) => `
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: {
      getCurrentPosition: (ok, fail) => setTimeout(() => fail({ code: ${code}, message: "simulated", PERMISSION_DENIED: 1, POSITION_UNAVAILABLE: 2, TIMEOUT: 3 }), 60),
      watchPosition: (ok, fail) => { setTimeout(() => fail({ code: ${code}, message: "simulated" }), 60); return 1; },
      clearWatch: () => {},
    },
  });
`;

async function login(b) {
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 45000 });
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);
  return p;
}

const stripText = () =>
  document.body.innerText.replace(/\n+/g, " | ").match(/مكانك[^|]*|[^|]*طلب[^|]*كم[^|]*|بندوّر على مكانك…|مش مسموح[^|]*|مكانك بياخد وقت[^|]*/g);

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  // --- 1. granted: the button must move the map to Asyut and change the count
  const granted = await b.createBrowserContext();
  await granted.overridePermissions(BASE, ["geolocation"]);
  const p1 = await granted.newPage();
  await p1.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p1.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 25 });
  await p1.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(8000);
  await p1.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("مكاني"));
    el?.click();
  });
  await sleep(6000);
  console.log("GRANTED:", JSON.stringify(await p1.evaluate(stripText)));
  console.log("GRANTED_URL:", p1.url());
  await p1.screenshot({ path: "/downloads/makani-granted.png" });

  // --- 2. refused: the reason must be on screen, in Arabic, with what to do
  const refused = await b.createBrowserContext();
  const p2 = await refused.newPage();
  await p2.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p2.evaluateOnNewDocument(denyScript(1));
  await p2.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(6000);
  await p2.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("مكاني"));
    el?.click();
  });
  await sleep(3000);
  console.log("REFUSED:", JSON.stringify(await p2.evaluate(stripText)));
  await p2.screenshot({ path: "/downloads/makani-refused.png" });

  // --- 3. timed out
  const timed = await b.createBrowserContext();
  const p3 = await timed.newPage();
  await p3.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p3.evaluateOnNewDocument(denyScript(3));
  await p3.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(6000);
  await p3.evaluate(() => {
    const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("مكاني"));
    el?.click();
  });
  await sleep(3000);
  console.log("TIMEOUT:", JSON.stringify(await p3.evaluate(stripText)));
  await p3.screenshot({ path: "/downloads/makani-timeout.png" });

  // --- 4. the card's "شوف تفاصيل الطلب" must open the task
  const p4 = await login(b);
  await p4.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(7000);
  //: Scroll the page once, then measure, then tap: measuring before the scroll
  //: settles gives coordinates for where the pin used to be.
  await p4.evaluate(() => {
    const pins = [...document.querySelectorAll(".map-pin")];
    const target = pins.find((pin) => {
      const r = pin.getBoundingClientRect();
      return r.top > 140 && r.bottom < 600;
    });
    (target || pins[0])?.scrollIntoView({ block: "center" });
  });
  await sleep(1200);
  const tapped = await p4.evaluate(() => {
    const pins = [...document.querySelectorAll(".map-pin")];
    for (const pin of pins) {
      const r = pin.getBoundingClientRect();
      if (r.top > 120 && r.bottom < 640) {
        const x = Math.round(r.x + r.width / 2);
        const y = Math.round(r.top + 10);
        const hit = document.elementFromPoint(x, y);
        return JSON.stringify({ x, y, inPin: Boolean(hit && hit.closest(".map-pin")) });
      }
    }
    return "no-clear-pin";
  });
  console.log("PIN:", tapped);
  const coords = JSON.parse(tapped);
  if (typeof coords === "object") {
    await p4.touchscreen.tap(coords.x, coords.y);
    await sleep(2500);
    console.log("CARD_OPEN:", await p4.evaluate(() => document.body.innerText.includes("اقفل الكارت")));
    await p4.screenshot({ path: "/downloads/details-card-open.png" });
    await p4.evaluate(() => {
      const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("شوف تفاصيل الطلب"));
      el?.click();
    });
    await sleep(4500);
    console.log("AFTER:", p4.url());
    console.log("DETAILS_TEXT:", JSON.stringify(await p4.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 220))));
    await p4.screenshot({ path: "/downloads/details-from-map-card.png" });
  }

  await b.close();
})();
