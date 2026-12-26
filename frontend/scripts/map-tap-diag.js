const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,150)));
  await p.goto("https://3lmashy.vercel.app/", { waitUntil: "domcontentloaded", timeout: 45000 });

  await sleep(4000);
  const info = await p.evaluate(() => {
    const pins = [...document.querySelectorAll(".map-pin")];
    if (!pins.length) return { pins: 0 };
    const r = pins[0].getBoundingClientRect();
    const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
    const top = document.elementFromPoint(cx, cy);
    return {
      pins: pins.length,
      rect: { x: Math.round(r.x), y: Math.round(r.y), w: Math.round(r.width), h: Math.round(r.height) },
      topTag: top ? top.tagName : null,
      topClass: top ? top.className : null,
      topIsInsidePin: top ? !!top.closest(".map-pin") : false,
      pinClasses: pins[0].className,
      pinPointer: getComputedStyle(pins[0]).pointerEvents,
    };
  });
  console.log("INFO:", JSON.stringify(info));
  await b.close();
})();
