const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2000);
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("افتح نزاع")); if (b) { b.scrollIntoView({block:"center"}); b.click(); } });
  await sleep(2000);
  const controls = await p.evaluate(() => ({
    selects: [...document.querySelectorAll("select")].map(s=>({id:s.id, options:[...s.options].map(o=>o.textContent.trim())})),
    textareas: [...document.querySelectorAll("textarea")].map(t=>({id:t.id, ph:t.placeholder})),
  }));
  console.log("CONTROLS:", JSON.stringify(controls).slice(0,500));
  const picked = await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="اتأخر كتير"); if (b) { b.click(); return true; } return false; });
  console.log("picked category chip:", picked);
  const ta = await p.$$("textarea").then(l => l[l.length-1]);
  if (ta) { await ta.click(); await ta.type("الشنطة وصلت متأخرة ساعتين، وكنت محتاجها في ميعادها."); }
  await sleep(500);
  await p.screenshot({ path: "/downloads/walk-11-dispute-form.png", fullPage: true });
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("ابعت النزاع")); if (b) b.click(); });
  await sleep(4500);
  const txt = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | ").match(/النزاعات[\s\S]{0,320}/)?.[0] ?? document.body.innerText.slice(0,300));
  console.log("AFTER:", txt.slice(0,340));
  await p.screenshot({ path: "/downloads/walk-12-dispute-open.png", fullPage: true });
  await b.close();
})();
