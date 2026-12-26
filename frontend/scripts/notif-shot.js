const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  for (const [phone, pass, out] of [["01000000021","MashyTest!2026","/downloads/notif-customer.png"],["01000000031","Exec1Test!2026","/downloads/notif-exec.png"]]) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
    await p.type("#phone", phone); await p.type("#password", pass);
    await p.click("button[type=submit]"); await sleep(3000);
    await p.goto(`${BASE}/notifications`, { waitUntil: "networkidle2" }); await sleep(2500);
    const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 600));
    console.log(`== ${phone}:`, text);
    await p.screenshot({ path: out, fullPage: true });
    await ctx.close();
  }
  await b.close();
})();
