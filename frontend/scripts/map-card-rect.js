const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto("https://3lmashy.vercel.app/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(4500);
  const t = await p.evaluate(() => {
    const pins = [...document.querySelectorAll(".map-pin")].filter(pin => { const r = pin.getBoundingClientRect(); return r.y > 0 && r.y < window.innerHeight; });
    if (!pins.length) return null;
    const r = pins[0].getBoundingClientRect();
    return { cx: Math.round(r.x + r.width/2), cy: Math.round(r.y + 15) };
  });
  if (!t) { console.log("no visible pin"); await b.close(); return; }
  await p.touchscreen.tap(t.cx, t.cy);
  await sleep(1500);
  const res = await p.evaluate(() => {
    const close = document.querySelector('[aria-label="اقفل الكارت"]');
    const holder = close ? close.closest("div.absolute") : null;
    const r = holder ? holder.getBoundingClientRect() : null;
    const map = document.querySelector(".leaflet-container")?.getBoundingClientRect();
    return {
      cardFound: !!close,
      cardRect: r ? { y: Math.round(r.y), h: Math.round(r.height), bottom: Math.round(r.bottom) } : null,
      mapRect: map ? { y: Math.round(map.y), h: Math.round(map.height), bottom: Math.round(map.bottom) } : null,
      viewportH: window.innerHeight,
      scrollY: Math.round(window.scrollY),
    };
  });
  console.log(JSON.stringify(res));
  await b.close();
})();
