const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto("https://3lmashy.vercel.app/tasks/19", { waitUntil: "networkidle2" }); await sleep(2000);
  await p.screenshot({ path: "/downloads/cancel-3-quiet.png", clip: { x:0, y:0, width:390, height:700 } });
  const clicked = await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="إلغاء المشوار"); if(!b) return "no button"; b.scrollIntoView({block:"center"}); b.click(); return "clicked"; });
  await sleep(1200);
  const txt = await p.evaluate(() => document.body.innerText.match(/متأكد[\s\S]{0,200}/)?.[0].replace(/\n/g," | ") ?? "no confirm text");
  console.log("click:", clicked, "| confirm:", txt);
  await p.screenshot({ path: "/downloads/cancel-4-confirm.png", clip: { x:0, y:0, width:390, height:700 } });
  await b.close();
})();
