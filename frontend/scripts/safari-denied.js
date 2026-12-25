const puppeteer = require("puppeteer-core");
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  // Simulate the Safari case: the permission is refused and no prompt appears.
  const ctx = b.defaultBrowserContext();
  await ctx.overridePermissions("https://3lmashy.vercel.app", []);
  await p.evaluateOnNewDocument(() => {
    const denied = (ok, err) => err && err({ code: 1, message: "User denied Geolocation" });
    navigator.geolocation.getCurrentPosition = (ok, err) => denied(ok, err);
    navigator.geolocation.watchPosition = (ok, err) => { denied(ok, err); return 1; };
  });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', "01000000021", { delay: 10 });
  await p.type('input[type="password"]', "MashyTest!2026", { delay: 10 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 2000));
  await p.goto("https://3lmashy.vercel.app/tasks/new", { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 3000));
  // open the picker
  const opened = await p.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(x => (x.textContent||"").includes("حدد على الخريطة"));
    if (btn) { btn.click(); return btn.textContent.trim(); }
    return null;
  });
  console.log("opened picker via:", opened);
  await new Promise(r => setTimeout(r, 4000));
  // tap مكاني, which is the gesture Safari wants
  await p.evaluate(() => {
    const btn = [...document.querySelectorAll("button")].find(x => (x.textContent||"").trim() === "مكاني");
    if (btn) btn.click();
  });
  await new Promise(r => setTimeout(r, 3000));
  const text = await p.evaluate(() => document.body.innerText.slice(0, 700));
  console.log("PAGE TEXT:\n" + text);
  await p.screenshot({ path: "/downloads/safari-denied-1.png" });
  await b.close();
})();
