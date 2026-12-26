const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);

  await p.goto(`${BASE}/tasks`, { waitUntil: "networkidle2" });
  await sleep(3000);
  const tasksText = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 700));
  console.log("TASKS PAGE:", tasksText);
  await p.screenshot({ path: "/downloads/live-tasks-mine.png" });

  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" });
  await sleep(3000);
  const formText = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | ").slice(0, 900));
  console.log("NEW TASK FORM:", formText);
  await p.screenshot({ path: "/downloads/live-new-form.png" });
  await b.close();
})();
