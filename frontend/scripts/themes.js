const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";

/**
 * Three palette treatments of the same screen, injected as CSS so that the
 * layout, the components, the spacing and the type scale are untouched: the
 * only thing that changes between the images is colour and surface.
 */
const COMMON = `
  .shadow-card { box-shadow: 0 1px 2px rgba(0,0,0,0.05), 0 6px 18px -12px rgba(0,0,0,0.22) !important; }
`;

const THEMES = {
  dafi: `
    body { background: #FBF6EC !important; color: #141C1A !important; }
    header { background: rgba(251,246,236,0.96) !important; border-color: #E7DFCF !important; }
    .bg-sand { background-color: #FBF6EC !important; }
    .bg-sand\\/60, .hover\\:bg-sand\\/60:hover { background-color: rgba(242,233,217,0.55) !important; }
    .bg-sand-deep { background-color: #F2E9D9 !important; }
    .bg-surface { background-color: #FFFFFF !important; }
    .bg-surface\\/95, .bg-surface\\/90 { background-color: rgba(255,255,255,0.96) !important; }
    .bg-sand\\/95, .bg-sand\\/90 { background-color: rgba(251,246,236,0.96) !important; }
    h1, h2, h3, h4 { color: #141C1A !important; }
    .bg-brand-50, .bg-brand-50\\/50, .bg-brand-50\\/60 { background-color: #EDF5F2 !important; }
    .bg-brand-600 { background-color: #0C5F52 !important; }
    .hover\\:bg-brand-700:hover { background-color: #084A40 !important; }
    .text-brand-700 { color: #084A40 !important; }
    .text-ink { color: #141C1A !important; }
    .text-ink-soft { color: #3C4744 !important; }
    .text-muted { color: #66736E !important; }
    .border-line { border-color: #E7DFCF !important; }
    .border-line-soft { border-color: #EFE8DA !important; }
    .bg-line { background-color: #E7DFCF !important; }
    h1 { font-size: 27px !important; line-height: 38px !important; font-weight: 800 !important; }
    h2 { font-size: 22px !important; line-height: 32px !important; font-weight: 800 !important; }
    .text-2xl { font-size: 26px !important; line-height: 34px !important; }
    .field { background-color: #FFFFFF !important; color: #141C1A !important; border-color: #E7DFCF !important; }
    .btn-primary { background-color: #0C5F52 !important; color: #FFFFFF !important; }
    .btn-primary:hover { background-color: #084A40 !important; }
  `,
  techni: `
    body { background: #F4F6F8 !important; color: #0E1A2B !important; }
    header { background: rgba(255,255,255,0.96) !important; border-color: #E2E7EC !important; }
    .bg-sand { background-color: #F4F6F8 !important; }
    .bg-sand\\/60, .hover\\:bg-sand\\/60:hover { background-color: rgba(226,231,236,0.5) !important; }
    .bg-sand-deep { background-color: #E9EDF1 !important; }
    .bg-surface { background-color: #FFFFFF !important; }
    .bg-surface\\/95, .bg-surface\\/90 { background-color: rgba(255,255,255,0.97) !important; }
    .bg-sand\\/95, .bg-sand\\/90 { background-color: rgba(244,246,248,0.97) !important; }
    h1, h2, h3, h4 { color: #0E1A2B !important; }
    .bg-brand-50, .bg-brand-50\\/50, .bg-brand-50\\/60 { background-color: #EEF2F6 !important; }
    .bg-brand-600 { background-color: #B8500F !important; }
    .hover\\:bg-brand-700:hover { background-color: #9C430B !important; }
    .text-brand-700 { color: #1E3A5F !important; }
    .text-ink { color: #0E1A2B !important; }
    .text-ink-soft { color: #33425A !important; }
    .text-muted { color: #5C6B80 !important; }
    .border-line { border-color: #E2E7EC !important; }
    .border-line-soft { border-color: #EDF1F4 !important; }
    .bg-line { background-color: #E2E7EC !important; }
    .text-white { color: #FFFFFF !important; }
    .bg-saffron-100 { background-color: #FCEFE3 !important; }
    .text-saffron-600 { color: #A8500F !important; }
    .map-pin span { background: #1E3A5F !important; }
    .map-cluster span { background: rgba(30,58,95,0.94) !important; }
    .bg-brand-600.rounded-full, .bg-brand-600.btn { background-color: #B8500F !important; }
    .field { background-color: #FFFFFF !important; color: #0E1A2B !important; border-color: #E2E7EC !important; }
    .btn-primary { background-color: #B8500F !important; color: #FFFFFF !important; }
    .btn-primary:hover { background-color: #9C430B !important; }
  `,
  leili: `
    body { background: #12171A !important; color: #F1EEE5 !important; }
    header { background: rgba(18,23,26,0.96) !important; border-color: #2B3337 !important; }
    .bg-sand { background-color: #12171A !important; }
    .bg-sand\\/60, .hover\\:bg-sand\\/60:hover { background-color: rgba(31,38,41,0.7) !important; }
    .bg-sand-deep { background-color: #232B2E !important; }
    .bg-surface { background-color: #1B2124 !important; }
    .bg-surface\\/95, .bg-surface\\/90 { background-color: rgba(27,33,36,0.97) !important; }
    .bg-sand\\/95, .bg-sand\\/90 { background-color: rgba(18,23,26,0.97) !important; }
    h1, h2, h3, h4 { color: #F1EEE5 !important; }
    .card { background-color: #1B2124 !important; border-color: #2B3337 !important; }
    .bg-brand-50, .bg-brand-50\\/50, .bg-brand-50\\/60 { background-color: #1A2B27 !important; }
    .bg-brand-600 { background-color: #4FC79B !important; }
    .hover\\:bg-brand-700:hover { background-color: #3FAE86 !important; }
    .text-brand-700 { color: #7FE0BC !important; }
    .text-ink { color: #F1EEE5 !important; }
    .text-ink-soft { color: #C6CDC7 !important; }
    .text-muted { color: #93A09A !important; }
    .border-line { border-color: #2B3337 !important; }
    .border-line-soft { border-color: #242C2F !important; }
    .bg-line { background-color: #2B3337 !important; }
    .text-white { color: #0B1512 !important; }
    .bg-saffron-100 { background-color: #2E2A1D !important; }
    .text-saffron-600 { color: #E8C87A !important; }
    .leaflet-tile { filter: invert(1) hue-rotate(180deg) brightness(0.86) contrast(0.92) !important; }
    .leaflet-container { background: #10161A !important; }
    .map-pin span { background: #4FC79B !important; color: #0B1512 !important; }
    .map-cluster span { background: rgba(79,199,155,0.92) !important; color: #0B1512 !important; }
    .field { background-color: #1B2124 !important; color: #F1EEE5 !important; border-color: #2B3337 !important; }
    .btn-primary { background-color: #4FC79B !important; color: #0B1512 !important; }
    .btn-primary:hover { background-color: #3FAE86 !important; }
  `,
};

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  for (const [name, css] of Object.entries(THEMES)) {
    const ctx = await b.createBrowserContext();
    await ctx.overridePermissions(BASE, ["geolocation"]);
    const p = await ctx.newPage();
    //: Taller than a phone so the header, the hero, the map and the card are all
    //: in one frame without scrolling; the width is what matters for the layout.
    await p.setViewport({ width: 390, height: 1180, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 25 });
    await p.goto(BASE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
    await sleep(9000);
    await p.addStyleTag({ content: COMMON + css });
    await sleep(600);
    //: open a task card on the map so the same frame shows the map, a pin, and
    //: the card with its price, route and chips.
    //: Put the map in the middle of the screen so a pin is tappable and the
    //: strip does not cover it.
    const tapped = await p.evaluate(() => {
      const pins = [...document.querySelectorAll(".map-pin")];
      for (const pin of pins) {
        const r = pin.getBoundingClientRect();
        if (r.top > 620 && r.bottom < 1030) {
          const x = Math.round(r.x + r.width / 2);
          const y = Math.round(r.top + 10);
          const hit = document.elementFromPoint(x, y);
          if (hit && hit.closest(".map-pin")) return { x, y };
        }
      }
      const rects = pins.map((pin) => Math.round(pin.getBoundingClientRect().top));
      return { none: rects };
    });
    if (tapped && tapped.x) {
      await p.touchscreen.tap(tapped.x, tapped.y);
      await sleep(2000);
    }
    const cardOpen = await p.evaluate(() =>
      [...document.querySelectorAll("button")].some((x) => (x.textContent || "").includes("شوف تفاصيل الطلب")),
    );
    console.log(name, "cardOpen:", cardOpen, "pin:", JSON.stringify(tapped));
    await p.screenshot({ path: `/downloads/theme-${name}.png` });
  }

  await b.close();
})();
