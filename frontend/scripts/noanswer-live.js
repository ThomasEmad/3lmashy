const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function login(b, phone, password) {
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", password);
  await p.click("button[type=submit]"); await sleep(3000);
  return p;
}

async function post(p, path, body) {
  return p.evaluate(async (path, body) => {
    const csrf = document.cookie.split("; ").find(c => c.startsWith("csrftoken="))?.split("=")[1] ?? "";
    const r = await fetch(path, {
      method: "POST",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
      credentials: "include",
      body: JSON.stringify(body),
    });
    return { status: r.status, body: await r.text() };
  }, path, body);
}

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const customer = await login(b, "01000000021", "MashyTest!2026");
  const executor = await login(b, "01000000031", "Exec1Test!2026");
  const TASK = process.env.TASK_ID || "26";

  const offer = await post(executor, `/api/v1/tasks/${TASK}/offers/`, { amount_egp: "60.00", eta_minutes: 30 });
  console.log("offer:", offer.status, offer.body.slice(0, 100));
  const list = await customer.evaluate(async (id) => {
    const r = await fetch(`/api/v1/tasks/${id}/offers/`, { credentials: "include" });
    return await r.text();
  }, TASK);
  const offers = JSON.parse(list);
  const arr = Array.isArray(offers) ? offers : (offers.results ?? offers.offers ?? []);
  console.log("offer keys:", Object.keys(offers).slice(0, 8).join(","), "count:", arr.length);
  const mine = arr.find(o => o.status === "PENDING") ?? arr[0];
  console.log("chosen offer:", mine && mine.id, mine && mine.status);
  const sel = await post(customer, `/api/v1/offers/${mine.id}/select/`, {});
  console.log("select:", sel.status, sel.body.slice(0, 120));
  const move = await post(executor, `/api/v1/tasks/${TASK}/transitions/`, { to_status: "GOING_TO_PICKUP" });
  console.log("move:", move.status, move.body.slice(0, 120));

  await executor.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" }); await sleep(2500);
  const cardText = await executor.evaluate(() => document.body.innerText.match(/مش لاقي رد من صاحب المشوار[\s\S]{0,200}/)?.[0].replace(/\n/g," | ") ?? "no card");
  console.log("EXEC CARD:", cardText);
  await executor.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="العميل مش بيرد"); if(b){b.scrollIntoView({block:"center"});b.click();} });
  await sleep(3500);
  const after = await executor.evaluate(() => document.body.innerText.match(/بلّغت صاحب المشوار[\s\S]{0,120}/)?.[0].replace(/\n/g," | ") ?? "no sent text");
  console.log("EXEC AFTER:", after);
  await executor.screenshot({ path: "/downloads/noanswer-1-executor.png" });

  await customer.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" }); await sleep(2500);
  const custText = await customer.evaluate(() => document.body.innerText.match(/المنفّذ مش لاقي رد منك[\s\S]{0,200}/)?.[0].replace(/\n/g," | ") ?? "no banner");
  console.log("CUSTOMER BANNER:", custText);
  await customer.evaluate(() => { const el=[...document.querySelectorAll("p")].find(x=>x.textContent.includes("المنفّذ مش لاقي رد")); if(el) el.scrollIntoView({block:"center"}); });
  await sleep(600);
  await customer.screenshot({ path: "/downloads/noanswer-2-customer.png" });

  await customer.goto(`${BASE}/notifications`, { waitUntil: "networkidle2" }); await sleep(2000);
  const notif = await customer.evaluate(() => document.body.innerText.match(/المنفّذ مش لاقي رد منك[\s\S]{0,160}/)?.[0].replace(/\n/g," | ") ?? "no notification");
  console.log("NOTIFICATION:", notif);
  await customer.screenshot({ path: "/downloads/noanswer-3-notification.png" });
  await b.close();
})();
