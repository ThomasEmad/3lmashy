const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(4000);
  console.log("after login url:", p.url());
  await p.goto("https://3lmashy.vercel.app/tasks/26", { waitUntil: "networkidle2" }); await sleep(3000);
  const top = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 800));
  console.log("TOP:", top);
  await p.screenshot({ path: "/downloads/nextstep-1-customer.png" });
  await b.close();
})();
