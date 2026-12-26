const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";
const API = BASE;

async function login(p, phone, password) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", phone);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await sleep(3500);
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();

  await login(p, "01000000031", "Exec1Test!2026");
  const asExecutor = await p.evaluate(async (api) => {
    const r = await fetch(`${api}/api/v1/tasks/37/offers/`, { credentials: "include" });
    return { status: r.status, body: await r.text() };
  }, API);
  console.log("EXECUTOR", asExecutor.status, asExecutor.body.slice(0, 700));

  await login(p, "01000000021", "MashyTest!2026");
  const asCustomer = await p.evaluate(async (api) => {
    const r = await fetch(`${api}/api/v1/tasks/37/offers/`, { credentials: "include" });
    return { status: r.status, body: await r.text() };
  }, API);
  console.log("CUSTOMER", asCustomer.status, asCustomer.body.slice(0, 900));
  await b.close();
})();
