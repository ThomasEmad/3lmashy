const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3500);
  await p.goto(`${BASE}/tasks`, { waitUntil: "networkidle2" }); await sleep(2000);
  const cdp = await p.createCDPSession();
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 2000, downloadThroughput: 50 * 1024, uploadThroughput: 50 * 1024 });
  const clicked = await p.evaluate(() => {
    const a = [...document.querySelectorAll('a[href^="/tasks/"]')].find(x => !x.getAttribute("href").includes("new"));
    if (a) { a.click(); return a.getAttribute("href"); }
    return null;
  });
  console.log("clicked:", clicked);
  await sleep(1500);
  const count = await p.evaluate(() => document.querySelectorAll(".animate-pulse").length).catch(() => -1);
  console.log("skeleton blocks:", count, "url:", p.url());
  await p.screenshot({ path: "/downloads/skeleton-1.png" });
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: 0, downloadThroughput: -1, uploadThroughput: -1 });
  await b.close();
})();
