const puppeteer = require("puppeteer-core");
const TASK = process.env.TASK_ID, BASE = "https://3lmashy.vercel.app";
async function login(p, phone, pw) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', phone, { delay: 8 });
  await p.type('input[type="password"]', pw, { delay: 8 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 1500));
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const ctx = b.defaultBrowserContext();
  await ctx.overridePermissions(BASE, ["geolocation"]);
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.setGeolocation({ latitude: 30.0588, longitude: 31.2001 }); // Mohandessin
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,160)));
  const shot = async (n) => { await new Promise(r=>setTimeout(r,900)); await p.screenshot({ path: `/downloads/${n}` }); console.log("shot", n); };
  const toCard = () => p.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>(x.textContent||"").includes("مكان المنفّذ")); if (el) el.scrollIntoView({block:"center"}); });

  await login(p, "01000000032", "Exec2Test!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>(x.textContent||"").includes("شارك مكاني")); if (b) b.click(); });
  await new Promise(r => setTimeout(r, 6000));
  console.log("sharing state:", await p.evaluate(() => { const m = document.body.innerText.match(/مكان المنفّذ[\s\S]{0,200}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await toCard();
  await shot("track-3-sharing.png");

  // customer reads it
  await login(p, "01000000021", "MashyTest!2026");
  await p.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 5000));
  console.log("customer sees:", await p.evaluate(() => { const m = document.body.innerText.match(/مكان المنفّذ[\s\S]{0,200}/); return m ? m[0].replace(/\n/g," | ") : "MISSING"; }));
  await toCard();
  await new Promise(r => setTimeout(r, 2500));
  await shot("track-4-customer-map.png");
  await b.close();
})();
