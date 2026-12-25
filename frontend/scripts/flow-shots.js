const puppeteer = require("puppeteer-core");

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = "/downloads";
const HERE = { latitude: 30.0459, longitude: 31.2401, accuracy: 25 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
}

async function dragMap(page, dx, dy) {
  const box = await page.evaluate(() => {
    const el = document.querySelector(".leaflet-container");
    if (!el) return null;
    const r = el.getBoundingClientRect();
    return { x: r.x, y: r.y, w: r.width, h: r.height };
  });
  if (!box) return false;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  for (let i = 1; i <= 12; i += 1) {
    await page.mouse.move(cx + (dx * i) / 12, cy + (dy * i) / 12);
    await sleep(30);
  }
  await page.mouse.up();
  return true;
}

async function clickText(page, text) {
  const clicked = await page.evaluate((needle) => {
    const el = [...document.querySelectorAll("button, a, summary")].find((node) =>
      (node.textContent || "").includes(needle),
    );
    if (!el) return false;
    el.scrollIntoView({ block: "center" });
    el.click();
    return true;
  }, text);
  await sleep(2500);
  return clicked;
}

async function login(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await page.type("#phone", "01000000002");
  await page.type("#password", "DemoPass!2026");
  await page.click("button[type=submit]");
  await sleep(3500);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const context = browser.defaultBrowserContext();
  await context.overridePermissions(BASE, ["geolocation"]);

  const page = await browser.newPage();
  page.on("console", (msg) => {
    if (msg.type() === "error") console.log("console:", msg.text().slice(0, 200));
  });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setGeolocation(HERE);

  await page.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(6000);
  await shot(page, "live-1-home");

  await login(page);
  await page.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await shot(page, "live-2-form");

  console.log("open pickup:", await clickText(page, "حدد على الخريطة"));
  await sleep(3500);
  await shot(page, "live-3-picker");

  console.log("drag:", await dragMap(page, -110, -90));
  await sleep(3000);
  await shot(page, "live-4-picker-moved");

  console.log("confirm:", await clickText(page, "أكد المكان ده"));
  await sleep(2000);
  await shot(page, "live-5-form-picked");

  // Desktop
  const desk = await browser.newPage();
  await desk.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await desk.setGeolocation(HERE);
  await desk.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(6000);
  await shot(desk, "live-6-home-desktop");
  await login(desk);
  await desk.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await shot(desk, "live-7-form-desktop");
  await clickText(desk, "حدد على الخريطة");
  await sleep(3500);
  await shot(desk, "live-8-picker-desktop");

  await browser.close();
})();
