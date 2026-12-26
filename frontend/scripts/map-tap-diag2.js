const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto("https://3lmashy.vercel.app/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(4500);
  // scroll the map into view
  const box = await p.evaluate(() => {
    const map = document.querySelector(".leaflet-container");
    if (!map) return null;
    map.scrollIntoView({ block: "center" });
    const r = map.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  await sleep(1200);
  const diag = await p.evaluate(() => {
    const pin = document.querySelector(".map-pin");
    if (!pin) return { pin: false };
    const r = pin.getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return {
      pin: true,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      topTag: top?.tagName ?? null,
      topClass: typeof top?.className === "string" ? top.className : null,
      insidePin: top ? !!top.closest(".map-pin") : false,
      cx: Math.round(cx), cy: Math.round(cy),
    };
  });
  console.log("DIAG:", JSON.stringify(diag), "map:", JSON.stringify(box));
  if (diag.pin && diag.cx) {
    await p.touchscreen.tap(diag.cx, diag.cy);
    await sleep(1500);
    const after = await p.evaluate(() => {
      const card = [...document.querySelectorAll("div")].find(d => d.textContent?.includes("شوف تفاصيل المشوار"));
      const cr = card ? card.getBoundingClientRect() : null;
      return {
        card: !!card,
        cardRect: cr ? { y: Math.round(cr.y), h: Math.round(cr.height) } : null,
        viewport: window.innerHeight,
      };
    });
    console.log("AFTER TAP:", JSON.stringify(after));
    await p.screenshot({ path: "/downloads/map-tap-after.png" });
  }
  await b.close();
})();
