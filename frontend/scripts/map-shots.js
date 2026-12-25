const puppeteer = require("puppeteer-core");

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = "/downloads";

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  page.on("console", (m) => {
    if (m.type() === "error") console.log("page-error:", m.text().slice(0, 200));
  });

  // 1. map home
  await page.goto(`${BASE}/`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3500);
  await shot(page, "map-1-home");

  // 2. open a marker card: click the first price pin
  let pin = await page.$(".map-pin");
  if (!pin) {
    const cluster = await page.$(".map-cluster");
    if (cluster) {
      const box = await cluster.boundingBox();
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
      await sleep(2500);
      pin = await page.$(".map-pin");
    }
  }
  if (pin) {
    await pin.click();
    await sleep(1200);
    await shot(page, "map-2-card");
  } else {
    console.log("no pin found");
  }

  // 3. list toggle
  const toggled = await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.trim() === "لستة");
    if (button) button.click();
    return Boolean(button);
  });
  await sleep(1200);
  await shot(page, "map-3-list");
  console.log("list toggled:", toggled);

  // 4. login as the demo customer, then the pin-dropping form
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await page.type("#phone", "01000000002");
  await page.type("#password", "DemoPass!2026");
  await page.click("button[type=submit]");
  await sleep(3500);
  await page.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(4000);
  await shot(page, "map-4-pin-form");

  // drag the pickup pin a little, then read the coordinates line
  const map = await page.$(".leaflet-container");
  if (map) {
    await page.evaluate((el) => el.scrollIntoView({ block: "center" }), map);
    await sleep(1500);
    const box = await map.boundingBox();
    await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.45);
    await sleep(2500);
    await shot(page, "map-5-pin-dropped");
    const coords = await page.evaluate(() => {
      const nodes = [...document.querySelectorAll("p")].map((p) => p.textContent || "");
      return nodes.find((t) => t.includes("الدبوس")) || "";
    });
    console.log("coords line:", coords.slice(0, 120));
  }

  await browser.close();
})().catch((error) => {
  console.error("FAILED", error.message);
  process.exit(1);
});
