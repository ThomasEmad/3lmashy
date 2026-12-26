const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const [phone, pass, id, clickLabel] = process.argv.slice(2);
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", pass);
  await p.click("button[type=submit]"); await sleep(3500);
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2500);
  if (clickLabel) {
    const ok = await p.evaluate((label) => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim().includes(label)); if (b) { b.scrollIntoView({block:"center"}); b.click(); return true; } return false; }, clickLabel);
    console.log("clicked", clickLabel, ok);
    await sleep(4000);
  }
  const d = await p.evaluate(() => ({
    buttons: [...document.querySelectorAll("button")].map(x=>x.textContent.trim()).filter(t=>t&&t.length<40),
    codes: [...new Set([...document.body.innerText.matchAll(/\b(\d{6})\b/g)].map(m=>m[1]))],
    text: document.body.innerText.replace(/\n+/g," | ").slice(0, 500),
  }));
  console.log(JSON.stringify(d, null, 1).slice(0, 1200));
  await b.close();
})();
