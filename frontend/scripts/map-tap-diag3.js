const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto("https://3lmashy.vercel.app/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(4500);
  const survey = await p.evaluate(() => {
    const maps = [...document.querySelectorAll(".leaflet-container")];
    const pins = [...document.querySelectorAll(".map-pin")];
    return {
      maps: maps.map(m => { const r = m.getBoundingClientRect(); return { y: Math.round(r.y), h: Math.round(r.height), w: Math.round(r.width) }; }),
      pins: pins.map(pin => { const r = pin.getBoundingClientRect(); return { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), visible: r.y > 0 && r.y < window.innerHeight }; }),
    };
  });
  console.log("SURVEY:", JSON.stringify(survey));
  const visible = survey.pins.find(x => x.visible);
  if (visible) {
    const cx = visible.x + visible.w / 2, cy = visible.y + 15;
    const hit = await p.evaluate((cx, cy) => {
      const el = document.elementFromPoint(cx, cy);
      return { tag: el?.tagName ?? null, cls: typeof el?.className === "string" ? el.className : null, inPin: el ? !!el.closest(".map-pin") : false };
    }, cx, cy);
    console.log("HIT at visible pin:", JSON.stringify(hit));
    await p.touchscreen.tap(cx, cy);
    await sleep(1500);
    const after = await p.evaluate(() => {
      const card = [...document.querySelectorAll("button")].find(b => b.textContent?.includes("شوف تفاصيل"));
      return { card: !!card, text: document.body.innerText.includes("اقفل الكارت") };
    });
    console.log("AFTER TAP:", JSON.stringify(after));
    await p.screenshot({ path: "/downloads/map-tap-after.png" });
  }
  await b.close();
})();
