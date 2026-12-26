const puppeteer = require("puppeteer-core");
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await new Promise(r=>setTimeout(r,3000));
  await p.goto("https://3lmashy.vercel.app/tasks/23", { waitUntil: "networkidle2" });
  await new Promise(r=>setTimeout(r,2500));
  const t = await p.evaluate(() => document.body.innerText.replace(/\n+/g," | "));
  console.log(t.slice(700, 2000));
  await b.close();
})();
