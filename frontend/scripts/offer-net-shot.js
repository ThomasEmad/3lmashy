/**
 * The offer's net, where a person decides it: عروضي, and the box on the task
 * page while he is still choosing the number (typed, never sent).
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", "01000000031");
  await p.type("#password", "Exec1Test!2026");
  await p.click("button[type=submit]");
  await sleep(4000);

  await p.goto(`${BASE}/offers`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await p.screenshot({ path: "/downloads/offer-net-list.png" });
  console.log("offers:", (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 700));

  await p.goto(`${BASE}/tasks/37`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  const typed = await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "العروض");
    heading?.scrollIntoView({ block: "start" });
    return Boolean(heading);
  });
  await sleep(800);
  const field = await p.$('input[inputmode="decimal"]');
  if (field) {
    await field.click();
    await field.type("80", { delay: 40 });
  }
  await sleep(1200);
  await p.screenshot({ path: "/downloads/offer-net-box.png" });
  console.log("heading found:", typed);
  console.log("box:", (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 800));
  await b.close();
})();
