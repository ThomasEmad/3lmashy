const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  const res = await p.goto("https://3lmashy.vercel.app/contact", { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(2000);
  await p.screenshot({ path: "/downloads/contact.png" });
  console.log("status", res.status());
  console.log((await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 400));
  await b.close();
})();
