const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = "https://3lmashy.vercel.app";
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3500);
  const out = await p.evaluate(async () => {
    const csrf = document.cookie.split("; ").find((c) => c.startsWith("csrftoken="))?.split("=")[1] ?? "";
    const r = await fetch("/api/v1/tasks/36/edit/", {
      method: "PATCH",
      headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
      credentials: "include",
      body: JSON.stringify({ title: "طلب توصيل من الأربعين للوليدية" }),
    });
    return { status: r.status, body: (await r.text()).slice(0, 160) };
  });
  console.log("PATCH:", JSON.stringify(out));
  await b.close();
})();
