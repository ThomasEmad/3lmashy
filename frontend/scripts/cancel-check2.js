const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  for (const id of [24]) {
    await p.goto(`https://3lmashy.vercel.app/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(1800);
    const has = await p.evaluate(() => [...document.querySelectorAll("button")].some(x=>x.textContent.trim()==="إلغاء المشوار"));
    const status = await p.evaluate(() => (document.body.innerText.match(/منشور|ملغي|شغال|جاري|تم التسليم/)||["?"])[0]);
    console.log("task", id, "status", status, "cancelButton", has);
    if (!has) continue;
    await p.screenshot({ path: "/downloads/cancel-5-quiet.png", clip: { x:0, y:0, width:390, height:720 } });
    await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="إلغاء المشوار"); b.scrollIntoView({block:"center"}); b.click(); });
    await sleep(1200);
    const txt = await p.evaluate(() => document.body.innerText.match(/متأكد[\s\S]{0,220}/)?.[0].replace(/\n/g," | ") ?? "no confirm text");
    console.log("confirm:", txt);
    await p.screenshot({ path: "/downloads/cancel-6-confirm.png", clip: { x:0, y:0, width:390, height:720 } });
    break;
  }
  await b.close();
})();
