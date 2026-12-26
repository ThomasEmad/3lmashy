const puppeteer = require("puppeteer-core");
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type('input[type="tel"], #phone', "01000000021", { delay: 10 });
  await p.type('input[type="password"]', "MashyTest!2026", { delay: 10 });
  await Promise.all([p.waitForNavigation({ waitUntil: "networkidle2" }).catch(()=>{}), p.click('button[type="submit"]')]);
  await new Promise(r => setTimeout(r, 2000));
  await p.goto("https://3lmashy.vercel.app/settings/phone", { waitUntil: "networkidle2" });
  await new Promise(r => setTimeout(r, 2500));
  console.log("BEFORE:\n" + await p.evaluate(() => document.body.innerText.slice(0, 600)));
  await p.screenshot({ path: "/downloads/phone-1-existing.png" });
  // ask for a code for a new number
  const input = await p.$('input[type="tel"], #phone');
  if (input) {
    await input.type("01000000099", { delay: 20 });
    await p.evaluate(() => {
      const btn = [...document.querySelectorAll("button")].find(x => (x.textContent||"").includes("ابعت الكود"));
      if (btn) btn.click();
    });
    await new Promise(r => setTimeout(r, 4000));
    console.log("AFTER SEND:\n" + await p.evaluate(() => document.body.innerText.slice(0, 400)));
    await p.screenshot({ path: "/downloads/phone-2-sent.png" });
    const codeInput = await p.$('#code');
    if (codeInput) {
      await codeInput.type(process.env.OTP_CODE || "", { delay: 20 });
      await p.evaluate(() => {
        const btn = [...document.querySelectorAll("button")].find(x => (x.textContent||"").includes("أكد الرقم"));
        if (btn) btn.click();
      });
      await new Promise(r => setTimeout(r, 4000));
      console.log("AFTER CONFIRM:\n" + await p.evaluate(() => document.body.innerText.slice(0, 500)));
      await p.screenshot({ path: "/downloads/phone-3-done.png" });
    }
  }
  await b.close();
})();
