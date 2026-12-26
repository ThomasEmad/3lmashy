/**
 * Bidding, end to end: an executor offers above the budget, revises it, and the
 * customer sees both the price and the net with the offer above the budget named.
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

async function login(p, phone, password) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", phone);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await sleep(4000);
}

async function offer(p, amount) {
  const field = await p.$('input[inputmode="decimal"]');
  if (!field) return "no price field";
  await field.click({ clickCount: 3 });
  await field.type(String(amount), { delay: 40 });
  await sleep(600);
  await p.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((node) =>
      /ابعت العرض|حدّث عرضي/.test((node.innerText || "").trim()),
    );
    button?.scrollIntoView({ block: "center" });
    button?.click();
  });
  await sleep(3500);
  return "sent";
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  await login(p, "01000000031", "Exec1Test!2026");
  await p.goto(`${BASE}/tasks/37`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  console.log("first offer (above the 90.00 budget):", await offer(p, 120));
  await sleep(1500);
  const afterFirst = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("executor sees:", (afterFirst.split("العروض")[1] ?? "").slice(0, 350));

  await p.goto(`${BASE}/tasks/37`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  console.log("revised offer:", await offer(p, 95));
  const afterSecond = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("after revise:", (afterSecond.split("العروض")[1] ?? "").slice(0, 350));

  // The customer's side of the same task.
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/37`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3500);
  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "العروض");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(800);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(500);
  await p.screenshot({ path: "/downloads/bidding-customer.png" });
  const customer = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("customer sees:", (customer.split("العروض")[1] ?? "").slice(0, 500));
  await b.close();
})();
