/**
 * حسابي as an executor with money: the withdrawal ask, then the balance after
 * the money is held, and the request waiting.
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
  await p.goto(`${BASE}/account`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3500);

  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "السحب");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(800);
  await p.evaluate(() => window.scrollBy(0, -70));
  await sleep(500);
  await p.screenshot({ path: "/downloads/withdrawals-before.png" });

  const before = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("before:", (before.split("السحب")[1] ?? "").slice(0, 300));

  // Ask for 20.00 to the saved address.
  const inputs = await p.$$('input');
  let amountInput = null;
  let addressInput = null;
  for (const input of inputs) {
    const placeholder = await input.evaluate((el) => el.getAttribute("placeholder") || "");
    if (placeholder.includes("المبلغ")) amountInput = input;
    if (placeholder.includes("إنستاباي")) addressInput = input;
  }
  if (amountInput) {
    await amountInput.click();
    await amountInput.type("20", { delay: 40 });
  }
  if (addressInput) {
    const value = await addressInput.evaluate((el) => el.value);
    if (!value) await addressInput.type("ahmed.sayed@instapay", { delay: 30 });
  }
  await sleep(500);
  await p.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((node) =>
      (node.innerText || "").trim().includes("اطلب السحب"),
    );
    button?.click();
  });
  await sleep(3500);
  await p.screenshot({ path: "/downloads/withdrawals-after.png" });
  const after = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("after:", (after.split("السحب")[1] ?? "").slice(0, 400));
  await b.close();
})();
