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
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await page.type("#phone", "01000000099");
  await page.type("#password", "StaffDemo!2026");
  await page.click("button[type=submit]");
  await sleep(5000);
  await page.screenshot({ path: "/downloads/totp-3-staff-code.png" });
  console.log("shot totp-3-staff-code");
  const text = await page.evaluate(() => document.body.innerText.slice(0, 300));
  console.log("PAGE:", text.replace(/\n+/g, " | "));
  await browser.close();
})();
