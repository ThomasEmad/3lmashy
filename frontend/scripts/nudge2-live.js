const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));
async function login(b, phone, password) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", password);
  await p.click("button[type=submit]"); await sleep(4000);
  return p;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const executor = await login(b, "01000000031", "Exec1Test!2026");
  await executor.goto(`${BASE}/tasks/26`, { waitUntil: "networkidle2" }); await sleep(2500);
  const label = await executor.evaluate(() => [...document.querySelectorAll("button")].map(b=>b.textContent.trim()).filter(t=>t.includes("ابعتله")||t.includes("مش بيرد")).join(" / ") || "none");
  console.log("BUTTONS:", label);
  const clicked = await executor.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.includes("ابعتله تاني")); if(b){b.scrollIntoView({block:"center"});b.click(); return true;} return false; });
  await sleep(3500);
  console.log("clicked:", clicked);
  console.log("EXEC:", await executor.evaluate(() => document.body.innerText.match(/بلّغت صاحب المشوار[\s\S]{0,60}/)?.[0].replace(/\n/g," | ") ?? "none"));
  await executor.screenshot({ path: "/downloads/nudge2-executor.png" });

  const customer = await login(b, "01000000021", "MashyTest!2026");
  await customer.goto(`${BASE}/notifications`, { waitUntil: "networkidle2" }); await sleep(2500);
  const first = await customer.evaluate(() => document.body.innerText.slice(0, 400).replace(/\n+/g," | "));
  console.log("NOTIF TOP:", first);
  await customer.screenshot({ path: "/downloads/nudge2-notification.png" });
  await b.close();
})();
