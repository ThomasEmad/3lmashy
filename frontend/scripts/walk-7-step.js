const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const id = process.argv[2] || "21";
const action = process.argv[3] || "dump";
async function login(b, phone, pass) {
  const p = await b.newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  p.on("pageerror", e => console.log("PAGEERROR:", String(e).slice(0,150)));
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone); await p.type("#password", pass);
  await p.click("button[type=submit]"); await sleep(3000);
  await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2" }); await sleep(2000);
  return p;
}
async function snap(p, label) {
  const d = await p.evaluate(() => ({
    chip: document.body.innerText.match(/^(مسودة|منشور|يستقبل عروض|اتقبل|رايح يستلم|استلم|في الطريق|اتسلّم|خلص|نزاع|ملغي)$/m)?.[0] ?? null,
    buttons: [...document.querySelectorAll("button")].map(x=>x.textContent.trim()).filter(t=>t&&t.length<45),
    codes: [...new Set([...document.body.innerText.matchAll(/\b(\d{6})\b/g)].map(m=>m[1]))],
    inputs: [...document.querySelectorAll("input")].map(x=>({id:x.id, ph:x.placeholder})),
  }));
  console.log(label, JSON.stringify(d).slice(0, 700));
  return d;
}
(async () => {
  const b = await puppeteer.launch({ executablePath: "/usr/bin/google-chrome", headless: "new", args: ["--no-sandbox","--disable-dev-shm-usage"] });
  const e = await login(b, "01000000031", "Exec1Test!2026");
  if (action !== "dump") {
    const done = await e.evaluate((action) => {
      const btn = [...document.querySelectorAll("button")].find(x => x.textContent.includes(action));
      if (btn) { btn.scrollIntoView({ block: "center" }); btn.click(); return true; }
      return false;
    }, action);
    console.log("exec clicked", action, ":", done);
    await sleep(4000);
  }
  await snap(e, "EXEC");
  await e.screenshot({ path: `/downloads/walk-s-exec-${action.replace(/\s/g,"_")}.png`, fullPage: true });
  const c = await login(b, "01000000021", "MashyTest!2026");
  await snap(c, "CUST");
  await c.screenshot({ path: `/downloads/walk-s-cust-${action.replace(/\s/g,"_")}.png`, fullPage: true });
  await b.close();
})();
