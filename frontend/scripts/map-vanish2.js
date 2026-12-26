const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SITE = process.env.SITE || "https://3lmashy.vercel.app";

const snapFn = () => {
  const pins = [...document.querySelectorAll(".map-pin")];
  const clusters = [...document.querySelectorAll(".map-cluster")];
  const panel = document.body.innerText;
  const grab = (re) => (panel.match(re) || [null])[0];
  return {
    pins: pins.length,
    clusters: clusters.length,
    pinTexts: pins.slice(0, 8).map((x) => x.textContent.trim()),
    header: grab(/\d+ طلب على الخريطة[^\n]*/),
    panelCount: grab(/\d+ طلب في \d+ كم[^\n]*/),
    toggle: grab(/(اعرض الأقرب|كل المشاوير)/),
    emptyNote: panel.includes("مفيش طلبات على الخريطة"),
    mapBlank: !!document.querySelector(".leaflet-container") && document.querySelectorAll(".leaflet-marker-pane > *").length === 0,
  };
};

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  await b.defaultBrowserContext().overridePermissions(SITE, ["geolocation"]);
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 200)));
  const snap = async (label) => console.log(label, JSON.stringify(await p.evaluate(snapFn)));
  const click = (text) =>
    p.evaluate((t) => {
      const el = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes(t));
      if (el) el.click();
      return !!el;
    }, text);

  await p.setGeolocation({ latitude: 30.0389, longitude: 31.2126, accuracy: 30 });
  await p.goto(SITE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(6000);
  await snap("A_open_cairo:");

  console.log("clicked_near:", await click("اعرض الأقرب"));
  await sleep(2500);
  await snap("B_after_nearby_filter:");

  await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 30 });
  await sleep(5000);
  await snap("C_geolocation_now_asyut:");

  console.log("clicked_makani:", await click("مكاني"));
  await sleep(6000);
  await snap("D_after_makani_asyut:");
  await p.screenshot({ path: "/downloads/vanish-D-blank.png" });

  await p.reload({ waitUntil: "domcontentloaded" });
  await sleep(7000);
  await snap("E_fresh_open_at_asyut:");
  await p.screenshot({ path: "/downloads/vanish-E-fresh-asyut.png" });

  await b.close();
})();
