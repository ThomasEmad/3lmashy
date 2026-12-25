const puppeteer = require("puppeteer-core");
(async () => {
  const browser = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await page.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2", timeout: 60000 });
  await new Promise(r => setTimeout(r, 3000));
  await page.screenshot({ path: "/downloads/google-1-login.png" });
  const has = await page.evaluate(() => document.body.innerText.includes("كمّل بحساب جوجل"));
  console.log("google button present:", has);
  await browser.close();
})();
