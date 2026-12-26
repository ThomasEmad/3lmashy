const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
async function mk(b, phone, pass) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,180)));
  p.on("response", async (r) => { if (r.url().includes("/messages")) console.log("MSG RESP", r.status(), r.request().method()); });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", pass);
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2500);
  return p;
}
async function send(p, text) {
  const ta = await p.$('textarea[aria-label="رسالتك"]');
  if (!ta) { console.log("NO COMPOSER"); return false; }
  await ta.click(); await ta.type(text);
  const ok = await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="ابعت"); if (b) { b.click(); return true; } return false; });
  await sleep(3000);
  return ok;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const c = await mk(b, "01000000021", "MashyTest!2026");
  const hasCard = await c.evaluate(() => document.body.innerText.includes("الكلام بينكم"));
  console.log("customer sees thread card:", hasCard);
  if (hasCard) {
    console.log("sent 1:", await send(c, "أنا في البيت لحد ٨ بالليل، لو وصلت بدري كلمني من هنا."));
  }
  const e = await mk(b, "01000000031", "Exec1Test!2026");
  const execSees = await e.evaluate(() => document.body.innerText.includes("الكلام بينكم"));
  console.log("executor sees thread card:", execSees);
  const first = await e.evaluate(() => document.body.innerText.match(/الكلام بينكم[\s\S]{0,220}/)?.[0].replace(/\n/g," | ") ?? "none");
  console.log("EXEC THREAD:", first.slice(0,240));
  if (execSees) console.log("sent 2:", await send(e, "تمام، هوصلك قبل ٧ إن شاء الله."));
  await c.reload({ waitUntil: "networkidle2" }); await sleep(2500);
  const both = await c.evaluate(() => document.body.innerText.match(/الكلام بينكم[\s\S]{0,320}/)?.[0].replace(/\n/g," | ") ?? "none");
  console.log("CUSTOMER THREAD:", both.slice(0,340));
  await c.evaluate(() => { const el=[...document.querySelectorAll("h2")].find(x=>x.textContent.includes("الكلام بينكم")); if (el) el.scrollIntoView({block:"start"}); });
  await sleep(600);
  await c.screenshot({ path: "/downloads/msg-1-customer.png" });
  await e.screenshot({ path: "/downloads/msg-2-executor.png" });
  await b.close();
})();
