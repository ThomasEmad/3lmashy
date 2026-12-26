const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,150)));
  p.on("response", async (r) => { if (r.url().includes("addresses")) console.log("ADDR", r.status(), r.request().method()); });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", "01000000021"); await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]"); await sleep(3000);
  // seed one saved place through the same API the form uses
  const created = await p.evaluate(async () => {
    const token = document.cookie.split("; ").find(c => c.startsWith("csrftoken="))?.split("=")[1] ?? "";
    const res = await fetch("/api/v1/auth/me/addresses/", {
      method: "POST",
      headers: { "content-type": "application/json", "x-csrftoken": token },
      body: JSON.stringify({ label: "البيت", address: "٤ شارع سليمان جوهر، الدقي، الجيزة", lat: "30.038895", lng: "31.212556" }),
    });
    return { status: res.status, body: (await res.text()).slice(0, 120) };
  });
  console.log("seed place:", JSON.stringify(created));
  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2" }); await sleep(2500);
  const chips = await p.evaluate(() => [...document.querySelectorAll("button")].map(x=>x.textContent.trim()).filter(t=>t==="البيت"));
  console.log("chips found:", chips.length);
  const used = await p.evaluate(() => { const b=[...document.querySelectorAll("button")].find(x=>x.textContent.trim()==="البيت"); if (b) { b.click(); return true; } return false; });
  await sleep(1500);
  console.log("chip clicked:", used);
  console.log("pin text:", await p.evaluate(() => document.body.innerText.match(/مكان الاستلام[\s\S]{0,120}/)?.[0].replace(/\n/g," | ") ?? "none"));
  await p.evaluate(() => { const el=[...document.querySelectorAll("p")].find(x=>x.textContent.includes("مكان الاستلام")); if (el) el.scrollIntoView({block:"center"}); });
  await sleep(500);
  await p.screenshot({ path: "/downloads/places-1.png" });
  await b.close();
})();
