const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,160)));
  const t0 = Date.now();
  await p.goto(BASE, { waitUntil: "networkidle2" });
  console.log("home loaded in ms:", Date.now() - t0);
  await p.screenshot({ path: "/downloads/walk-1-home.png" });
  const home = await p.evaluate(() => ({
    text: document.body.innerText.replace(/\n+/g, " | ").slice(0, 500),
    buttons: [...document.querySelectorAll("a,button")].map(x => x.textContent.trim()).filter(Boolean).slice(0, 20),
  }));
  console.log("HOME:", JSON.stringify(home));

  const t1 = Date.now();
  await p.goto(`${BASE}/register`, { waitUntil: "networkidle2" });
  console.log("register loaded in ms:", Date.now() - t1);
  const fields = await p.evaluate(() => [...document.querySelectorAll("input,select,textarea")].map(x => ({
    id: x.id, type: x.type, required: x.required, ph: x.placeholder,
  })));
  console.log("REGISTER FIELDS:", JSON.stringify(fields));
  const labels = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 700));
  console.log("REGISTER TEXT:", labels);
  await p.screenshot({ path: "/downloads/walk-2-register.png", fullPage: true });
  await b.close();
})();
