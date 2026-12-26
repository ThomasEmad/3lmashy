const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("response", async (r) => { if (r.url().includes("/api/v1/tasks")) console.log("API:", r.status(), decodeURIComponent(r.url()).slice(30, 200)); });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000031"); await p.type("#password", "Exec1Test!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/available?sort=dearest`, { waitUntil: "networkidle2" }); await sleep(2500);
  const cards = await p.evaluate(() => [...document.querySelectorAll("article")].map(a => a.innerText.split("\n")[0]));
  console.log("CARDS:", JSON.stringify(cards));
  await b.close();
})();
