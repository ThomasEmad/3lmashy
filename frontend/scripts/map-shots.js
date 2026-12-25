const puppeteer = require("puppeteer-core");

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = "/downloads";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
}

async function cardOpen(page) {
  return page.evaluate(() =>
    [...document.querySelectorAll("button")].some((b) => b.textContent.includes("شوف تفاصيل المشوار")),
  );
}

async function clickPin(page) {
  const handle = await page.$(".map-pin");
  if (!handle) return false;
  await page.evaluate((el) => el.scrollIntoView({ block: "center" }), handle);
  await sleep(600);
  const box = await handle.boundingBox();
  if (box) {
    await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    await sleep(1500);
    if (await cardOpen(page)) return true;
  }
  // The divIcon can sit under the sticky filter bar at this scroll position, so
  // fall back to the marker element's own click handler.
  await page.evaluate(() => document.querySelector(".map-pin").click());
  await sleep(1500);
  return cardOpen(page);
}

async function loginAndOpenForm(page) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await page.type("#phone", "01000000002");
  await page.type("#password", "DemoPass!2026");
  await page.click("button[type=submit]");
  await sleep(3500);
  await page.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3500);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  // ---- phone width ----
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(4000);
  await shot(page, "map-1-home");

  let opened = await clickPin(page);
  if (!opened) {
    const cluster = await page.$(".map-cluster");
    if (cluster) {
      const box = await cluster.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(2500);
      opened = await clickPin(page);
    }
  }
  console.log("card opened by mouse click:", opened);
  await shot(page, "map-2-card");

  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "لستة");
    if (button) button.click();
  });
  await sleep(1500);
  await shot(page, "map-3-list");

  await loginAndOpenForm(page);
  const picker = await page.$(".leaflet-container");
  if (picker) {
    await page.evaluate((el) => el.scrollIntoView({ block: "center" }), picker);
    await sleep(2500);
    await shot(page, "map-4-pin-form");
    const box = await picker.boundingBox();
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
    await sleep(3000);
    await shot(page, "map-5-pin-dropped");
    const coords = await page.evaluate(() => {
      const node = [...document.querySelectorAll("p")].find((p) => (p.textContent || "").includes("الدبوس:"));
      return node ? node.textContent.trim() : "";
    });
    console.log("coords:", coords.slice(0, 110));
    const tiles = await page.evaluate((el) => el.querySelectorAll(".leaflet-tile-loaded").length, picker);
    const size = await page.evaluate((el) => `${el.clientWidth}x${el.clientHeight}`, picker);
    console.log("picker tiles:", tiles, "size:", size);
  }

  // ---- desktop width, same picker ----
  const desk = await browser.newPage();
  await desk.setViewport({ width: 1440, height: 900, deviceScaleFactor: 1 });
  await loginAndOpenForm(desk);
  const deskPicker = await desk.$(".leaflet-container");
  if (deskPicker) {
    await desk.evaluate((el) => el.scrollIntoView({ block: "center" }), deskPicker);
    await sleep(2500);
    await shot(desk, "map-6-picker-desktop");
    const tiles = await desk.evaluate((el) => el.querySelectorAll(".leaflet-tile-loaded").length, deskPicker);
    const size = await desk.evaluate((el) => `${el.clientWidth}x${el.clientHeight}`, deskPicker);
    console.log("desktop picker tiles:", tiles, "size:", size);
  }

  await browser.close();
})().catch((error) => {
  console.error("FAILED", error.message);
  process.exit(1);
});
