const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto("https://3lmashy.vercel.app/login", { waitUntil: "networkidle2" });
  await p.type("#phone","01000000021"); await p.type("#password","MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto("https://3lmashy.vercel.app/tasks/new", { waitUntil: "networkidle2" }); await sleep(2200);
  await p.type("#title","مشوار للتجربة");
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة"))[0]; if(b){b.scrollIntoView({block:"center"});b.click();} });
  await sleep(3200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if(b)b.click(); });
  await sleep(1100);
  const i1 = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]'); await i1.type("الدقي"); await p.keyboard.press("Enter"); await sleep(3600);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if(b)b.click(); }); await sleep(2200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if(b)b.click(); }); await sleep(2000);
  await p.evaluate(() => { const b=[...document.querySelectorAll("button")].filter(x=>x.textContent.includes("حدد على الخريطة")).pop(); if(b){b.scrollIntoView({block:"center"});b.click();} });
  await sleep(3200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("مش لاقي المكان")); if(b)b.click(); });
  await sleep(1100);
  const i2 = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]'); await i2.type("المهندسين"); await p.keyboard.press("Enter"); await sleep(3600);
  await p.evaluate(() => { const b=document.querySelector('[role="dialog"] li button'); if(b)b.click(); }); await sleep(2200);
  await p.evaluate(() => { const b=[...document.querySelectorAll('[role="dialog"] button')].find(x=>x.textContent.includes("أكد المكان")); if(b)b.click(); }); await sleep(2500);
  const w = await p.$("#weight"); await w.click({clickCount:3}); await w.type("8"); await sleep(1500);
  const card = await p.evaluate(() => {
    const el=[...document.querySelectorAll("p")].find(x=>x.textContent.trim()==="السعر المقترح");
    const box=el?.closest("div");
    if(box){ box.scrollIntoView({block:"center"}); }
    return box?.innerText.replace(/\n/g," | ") ?? "no card";
  });
  console.log("CARD:", card);
  await sleep(800);
  await p.screenshot({ path: "/downloads/suggest-kilos.png" });
  await b.close();
})();
