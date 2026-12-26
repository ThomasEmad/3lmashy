const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise(r => setTimeout(r, ms));

async function login(b, phone, password) {
  //: A separate context per person: one cookie jar would make the second login
  //: overwrite the first, which is exactly how a test lies about who is looking.
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", password);
  await p.click("button[type=submit]"); await sleep(3500);
  return p;
}
async function post(p, path, body) {
  return p.evaluate(async (path, body) => {
    const csrf = document.cookie.split("; ").find(c => c.startsWith("csrftoken="))?.split("=")[1] ?? "";
    const r = await fetch(path, { method: "POST", headers: { "Content-Type": "application/json", "X-CSRFToken": csrf }, credentials: "include", body: JSON.stringify(body) });
    return { status: r.status, body: await r.text() };
  }, path, body);
}
async function getJson(p, path) {
  const t = await p.evaluate(async (path) => (await fetch(path, { credentials: "include" })).text(), path);
  try { return JSON.parse(t); } catch { return t; }
}

(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const TASK = process.env.TASK_ID || "26";
  const customer = await login(b, "01000000021", "MashyTest!2026");
  const executor = await login(b, "01000000031", "Exec1Test!2026");

  const pickup = await getJson(customer, `/api/v1/tasks/${TASK}/codes/PICKUP/`);
  console.log("pickup code:", pickup.code);
  const picked = await post(executor, `/api/v1/tasks/${TASK}/transitions/`, { to_status: "PICKED_UP", code: pickup.code });
  console.log("picked up:", picked.status, picked.body.slice(0, 90));
  const transit = await post(executor, `/api/v1/tasks/${TASK}/transitions/`, { to_status: "IN_TRANSIT" });
  console.log("in transit:", transit.status);
  const delivery = await getJson(customer, `/api/v1/tasks/${TASK}/codes/DELIVERY/`);
  console.log("delivery code:", delivery.code);
  const delivered = await post(executor, `/api/v1/tasks/${TASK}/transitions/`, { to_status: "DELIVERED", code: delivery.code });
  console.log("delivered:", delivered.status, delivered.body.slice(0, 90));
  const completed = await post(customer, `/api/v1/tasks/${TASK}/transitions/`, { to_status: "COMPLETED" });
  console.log("completed:", completed.status, completed.body.slice(0, 90));

  const rated = await post(customer, `/api/v1/tasks/${TASK}/ratings/`, { score: 5, comment: "وصل بسرعة" });
  console.log("customer rated:", rated.status, rated.body.slice(0, 90));
  const ratedBack = await post(executor, `/api/v1/tasks/${TASK}/ratings/`, { score: 5, comment: "تمام" });
  console.log("executor rated:", ratedBack.status);

  await customer.goto(`${BASE}/tasks/${TASK}`, { waitUntil: "networkidle2" }); await sleep(3000);
  console.log("FINAL PAGE:", await customer.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 600)));
  await customer.screenshot({ path: "/downloads/fullpath-completed.png" });

  await executor.goto(`${BASE}/earnings`, { waitUntil: "networkidle2" }); await sleep(2500);
  console.log("EARNINGS:", await executor.evaluate(() => document.body.innerText.replace(/\n+/g," | ").slice(0, 500)));
  await executor.screenshot({ path: "/downloads/fullpath-earnings.png" });
  await b.close();
})();
