const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const SITE = process.env.SITE || "https://3lmashy.vercel.app";

const probe = () => {
  const pins = [...document.querySelectorAll(".map-pin")];
  const panel = document.body.innerText;
  const grab = (re) => (panel.match(re) || [null])[0];
  return {
    pins: pins.length,
    clusters: document.querySelectorAll(".map-cluster").length,
    pinTexts: pins.map((x) => x.textContent.trim()),
    header: grab(/\d+ طلب على الخريطة[^\n]*/),
    panelCount: grab(/\d+ طلب في \d+ كم[^\n]*|مفيش طلبات في \d+ كم[^\n]*/),
    escape: grab(/مفيش طلبات في \d+ كم من مكانك/),
    widen: grab(/وسّع لـ \d+ كم/),
    showAll: grab(/وريني الكل/),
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
  p.on("pageerror", (e) => console.log("PAGEERROR", String(e).slice(0, 160)));
  const snap = async (label) => console.log(label, JSON.stringify(await p.evaluate(probe)));

  await p.setGeolocation({ latitude: 30.0389, longitude: 31.2126, accuracy: 30 });
  await p.goto(SITE + "/", { waitUntil: "domcontentloaded", timeout: 45000 });
  await sleep(7000);
  await snap("A_cairo:");
  await p.screenshot({ path: "/downloads/mapfix-a-cairo.png" });

  // the owner's own steps: change the device position, come back to the map
  await p.setGeolocation({ latitude: 27.1811, longitude: 31.1839, accuracy: 30 });
  await sleep(7000);
  await snap("B_asyut_after_change:");
  await p.screenshot({ path: "/downloads/mapfix-b-asyut.png" });

  // somewhere with nothing around it: the empty circle must offer a way out
  await p.setGeolocation({ latitude: 31.2001, longitude: 29.9187, accuracy: 30 });
  await sleep(7000);
  await snap("C_alexandria_nothing:");
  await p.screenshot({ path: "/downloads/mapfix-c-alexandria.png" });

  await b.close();
})();
