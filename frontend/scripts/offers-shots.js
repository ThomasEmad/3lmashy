const puppeteer = require("puppeteer-core");

const BASE = "https://3lmashy.vercel.app";
const TASK = process.env.TASK_ID;

async function login(page, phone, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await page.type('input[type="tel"], #phone', phone, { delay: 10 });
  await page.type('input[type="password"]', password, { delay: 10 });
  await Promise.all([
    page.waitForNavigation({ waitUntil: "networkidle2" }).catch(() => {}),
    page.click('button[type="submit"]'),
  ]);
  await new Promise((r) => setTimeout(r, 2500));
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  // Customer: the ranked list
  let page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await login(page, "01000000021", "MashyTest!2026");
  await page.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise((r) => setTimeout(r, 3000));
  const panel = await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent.includes("العروض"));
    return h ? h.closest("div")?.parentElement?.innerText.slice(0, 600) : "NO PANEL";
  });
  console.log("CUSTOMER PANEL TEXT:\n" + panel);
  await page.screenshot({ path: "/downloads/offers-1-customer.png", fullPage: false });
  // Scroll to the offers list so the ranked offers and the choose buttons are visible.
  await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent.includes("العروض"));
    if (h) h.scrollIntoView({ block: "start" });
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "/downloads/offers-2-customer-list.png", fullPage: false });
  const el = await page.evaluateHandle(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent.includes("العروض"));
    return h ? h.closest(".rounded-2xl, section, div[class*='shadow']") : null;
  });
  if (el.asElement()) {
    await el.asElement().screenshot({ path: "/downloads/offers-2-customer-panel.png" }).catch(() => {});
  }
  await page.close();

  // Executor: the offer form
  page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await login(page, "01000000032", "Exec2Test!2026");
  await page.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise((r) => setTimeout(r, 3000));
  const execText = await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent.includes("العروض"));
    return h ? h.closest("div")?.parentElement?.innerText.slice(0, 600) : "NO PANEL";
  });
  console.log("\nEXECUTOR PANEL TEXT:\n" + execText);
  await page.screenshot({ path: "/downloads/offers-3-executor.png", fullPage: false });
  await page.evaluate(() => {
    const h = [...document.querySelectorAll("h2")].find((x) => x.textContent.includes("العروض"));
    if (h) h.scrollIntoView({ block: "start" });
  });
  await new Promise((r) => setTimeout(r, 800));
  await page.screenshot({ path: "/downloads/offers-4-executor-form.png", fullPage: false });

  await browser.close();
})();
