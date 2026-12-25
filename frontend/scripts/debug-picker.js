const puppeteer = require("puppeteer-core");
const BASE = process.env.BASE || "http://127.0.0.1:3000";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
  const failed = [];
  page.on("console", (m) => { if (m.text().includes("[picker]")) console.log("CONSOLE", m.text()); });
  page.on("requestfailed", (r) => failed.push(`${r.url().slice(0, 60)} ${r.failure()?.errorText}`));
  page.on("response", (r) => {
    if (r.url().includes("tile.openstreetmap.org") && r.status() >= 400) failed.push(`${r.url().slice(0, 60)} ${r.status()}`);
  });
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await page.type("#phone", "01000000002");
  await page.type("#password", "DemoPass!2026");
  await page.click("button[type=submit]");
  await sleep(4000);
  console.log("after login:", page.url());
  await page.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(8000);
  console.log("form url:", page.url());
  const picker = await page.$(".leaflet-container");
  if (picker) await page.evaluate((el) => el.scrollIntoView({ block: "center" }), picker);
  await sleep(2500);
  const info = await page.evaluate(() => {
    const box = document.querySelector(".leaflet-container");
    if (!box) return { noMap: true, body: document.body.innerText.slice(0, 120) };
    const r = box.getBoundingClientRect();
    const pane = box.querySelector(".leaflet-map-pane");
    const tiles = [...box.querySelectorAll(".leaflet-tile")];
    const loaded = tiles.filter((t) => t.classList.contains("leaflet-tile-loaded"));
    return {
      container: { w: Math.round(r.width), h: Math.round(r.height), x: Math.round(r.x), y: Math.round(r.y) },
      paneTransform: pane ? getComputedStyle(pane).transform : null,
      tileTotal: tiles.length,
      tileLoaded: loaded.length,
      firstTiles: loaded.slice(0, 4).map((t) => {
        const tr = t.getBoundingClientRect();
        return { x: Math.round(tr.x), y: Math.round(tr.y), w: Math.round(tr.width), h: Math.round(tr.height), src: t.src.slice(-28) };
      }),
      dir: getComputedStyle(box).direction,
      tilePane: (() => { const t = box.querySelector(".leaflet-tile-pane"); return t ? getComputedStyle(t).transform : null; })(),
      tileContainers: [...box.querySelectorAll(".leaflet-tile-container")].map((c) => getComputedStyle(c).transform),
      boxStyle: (() => { const c = getComputedStyle(box); return { pos: c.position, h: c.height, pad: c.padding, box: c.boxSizing }; })(),
    };
  });
  console.log("CONTAINER", JSON.stringify(info.container), "pane", info.paneTransform, "tiles", info.tileTotal, info.tileLoaded, "ys", (info.firstTiles||[]).map(t=>t.y).join(","), "dir", info.dir);
  console.log("failed requests:", failed.slice(0, 6));
  await browser.close();
})().catch((e) => {
  console.error("FAILED", e.message);
  process.exit(1);
});
