const puppeteer = require("puppeteer-core");
const BASE = process.env.BASE || "https://3lmashy.vercel.app";
const OUT = "/downloads";
const HERE = { latitude: 30.0459, longitude: 31.2401, accuracy: 25 };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name, "url:", page.url());
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const ctx = browser.defaultBrowserContext();
  await ctx.overridePermissions(BASE, ["geolocation"]);
  const page = await browser.newPage();
  page.on("console", (m) => { if (m.type() === "error") console.log("CONSOLE:", m.text().slice(0, 160)); });
  page.on("requestfailed", (r) => console.log("FAILED:", r.url().slice(0, 120), r.failure()?.errorText));
  page.on("response", (r) => { if (r.status() >= 400) console.log("HTTP", r.status(), r.url().slice(0, 120)); });
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.setGeolocation(HERE);

  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await page.type("#phone", "01000000002");
  await page.type("#password", "DemoPass!2026");
  await page.click("button[type=submit]");
  await sleep(4500);

  await page.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await page.type("#title", "شنطة من البيت للشغل");
  const budget = await page.$("#budget");
  if (budget) await budget.type("75");
  await shot(page, "path-1-form-filled");

  const opened = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("حدد على الخريطة"));
    if (!b) return "no-button";
    b.click();
    return "clicked";
  });
  console.log("open:", opened);
  await sleep(4000);
  const dialog = await page.evaluate(() => {
    const el = document.querySelector('[role="dialog"]');
    return el ? { present: true, label: el.getAttribute("aria-label") } : { present: false };
  });
  console.log("dialog:", JSON.stringify(dialog));
  await shot(page, "path-2-picker-open");

  // Search inside the picker
  const searchOpened = await page.evaluate(() => {
    const b = [...document.querySelectorAll("button")].find((x) => x.textContent.includes("مش لاقي المكان"));
    if (!b) return false;
    b.click();
    return true;
  });
  console.log("search opened:", searchOpened);
  await sleep(1200);
  const input = await page.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (input) { await input.type("ميدان التحرير"); await page.keyboard.press("Enter"); }
  await sleep(3500);
  const hits = await page.evaluate(() => [...document.querySelectorAll('[role="dialog"] li button')].map((b) => b.textContent.trim()).slice(0, 4));
  console.log("hits:", JSON.stringify(hits));
  await shot(page, "path-3-search-results");

  if (hits.length) {
    await page.evaluate(() => { document.querySelector('[role="dialog"] li button').click(); });
    await sleep(3000);
    await shot(page, "path-4-result-chosen");
  }

  await page.evaluate(() => {
    const b = [...document.querySelectorAll('[role="dialog"] button')].find((x) => x.textContent.includes("أكد المكان"));
    if (b) b.click();
  });
  await sleep(2500);
  const state = await page.evaluate(() => ({
    title: document.querySelector("#title")?.value ?? null,
    budget: document.querySelector("#budget")?.value ?? null,
    address: document.body.innerText.includes("ميدان") || document.body.innerText.includes("التحرير"),
  }));
  console.log("form state after confirm:", JSON.stringify(state));
  await shot(page, "path-5-back-in-form");

  await browser.close();
})();
