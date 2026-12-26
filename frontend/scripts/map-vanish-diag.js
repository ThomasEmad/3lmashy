const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SITE = "https://3lmashy.vercel.app";

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const ctx = b.defaultBrowserContext();
  await ctx.overridePermissions(SITE, ["geolocation"]);
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("console", (m) => {
    const t = m.text();
    if (/error|warn/i.test(m.type())) console.log("PAGE", m.type(), t.slice(0, 200));
  });
  p.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 300)));

  const snap = async (label) => {
    const s = await p.evaluate(() => {
      const pins = [...document.querySelectorAll(".map-pin")];
      const clusters = [...document.querySelectorAll(".map-cluster")];
      const mapEl = document.querySelector(".leaflet-container");
      const panel = document.body.innerText;
      const grab = (re) => (panel.match(re) || [null])[0];
      return {
        pins: pins.length,
        clusters: clusters.length,
        pinTexts: pins.slice(0, 6).map((x) => x.textContent.trim()),
        headerCount: grab(/\d+ طلب على الخريطة[^\n]*/),
        panelCount: grab(/\d+ طلب في \d+ كم[^\n]*/),
        toggle: grab(/(اعرض الأقرب|كل المشاوير)/),
        tiles: document.querySelectorAll(".leaflet-tile-loaded").length,
        emptyNote: panel.includes("مفيش طلبات على الخريطة"),
        mapExists: !!mapEl,
        markerPane: document.querySelectorAll(".leaflet-marker-pane > *").length,
      };
    });
    console.log(label, JSON.stringify(s));
  };

  await p.setGeolocation({ latitude: 30.0389, longitude: 31.2126, accuracy: 30 });
  await p.goto(SITE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(6000);
  await snap("A_first_open_cairo:");

  // change location to Asyut, like the owner did
  await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 30 });
  await sleep(6000);
  await snap("B_after_geolocation_change_asyut:");

  // press the "مكاني" button
  const pressed = await p.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find((x) => (x.textContent || "").includes("مكاني"));
    if (btn) btn.click();
    return !!btn;
  });
  await sleep(6000);
  await snap("C_after_press_makani:");

  // leave the map tab and come back
  await p.evaluate(() => {
    const b2 = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "لستة");
    if (b2) b2.click();
  });
  await sleep(1500);
  await p.evaluate(() => {
    const b3 = [...document.querySelectorAll("button")].find((x) => x.textContent?.trim() === "خريطة");
    if (b3) b3.click();
  });
  await sleep(6000);
  await snap("D_after_list_and_back:");

  // back to Cairo
  await p.setGeolocation({ latitude: 30.0389, longitude: 31.2126, accuracy: 30 });
  await sleep(6000);
  await snap("E_back_to_cairo:");

  await p.screenshot({ path: "/downloads/vanish-E.png" });
  console.log("pressed_makani:", pressed);
  await b.close();
})();
