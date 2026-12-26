const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const PAGES = [
  ["home", "/", false],
  ["available", "/available", true],
  ["task-detail", "/tasks/26", true],
  ["earnings", "/earnings", true],
];
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const results = [];
  for (const [name, path, needsLogin] of PAGES) {
    const ctx = await b.createBrowserContext();
    const p = await ctx.newPage();
    await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const cdp = await p.createCDPSession();
    await cdp.send("Network.enable");
    await cdp.send("Network.clearBrowserCache");
    if (needsLogin) {
      await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
      await p.type("#phone", "01000000031"); await p.type("#password", "Exec1Test!2026");
      await p.click("button[type=submit]"); await sleep(3000);
      await cdp.send("Network.clearBrowserCache");
    }
    const t0 = Date.now();
    await p.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded", timeout: 45000 });
    const loadMs = Date.now() - t0;
    await sleep(1200);
    const stats = await p.evaluate(() => {
      const res = performance.getEntriesByType("resource");
      const js = res.filter(r => r.name.includes(".js")).reduce((n, r) => n + (r.encodedBodySize || 0), 0);
      const css = res.filter(r => r.name.includes(".css")).reduce((n, r) => n + (r.encodedBodySize || 0), 0);
      const total = res.reduce((n, r) => n + (r.encodedBodySize || 0), 0);
      const nav = performance.getEntriesByType("navigation")[0] || {};
      return {
        requests: res.length,
        jsKb: Math.round(js / 1024),
        cssKb: Math.round(css / 1024),
        totalKb: Math.round(total / 1024),
        domContentLoaded: Math.round((nav.domContentLoadedEventEnd || 0)),
        firstPaint: Math.round(performance.getEntriesByName("first-contentful-paint")[0]?.startTime || 0),
        domNodes: document.querySelectorAll("*").length,
      };
    });
    results.push({ page: name, path, loadMs, ...stats });
    await ctx.close();
  }
  console.log(JSON.stringify(results, null, 1));
  await b.close();
})();
