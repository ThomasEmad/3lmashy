/**
 * What the executor sees on the list, then the three test tasks taken down.
 *
 * The list is the surface an executor actually browses, and it builds its own
 * markup rather than using TaskCard - so it gets its own look before the test
 * data is removed from the public map.
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";

async function login(p, phone, password) {
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", phone);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await sleep(4000);
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  // The executor's list.
  await login(p, "01000000031", "Exec1Test!2026");
  await p.goto(`${BASE}/available`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await p.screenshot({ path: "/downloads/place-name-executor.png" });
  const text = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  console.log("available:", text.slice(0, 600));

  // Take the three test tasks off the public map.
  await login(p, "01000000021", "MashyTest!2026");
  for (const id of ["40", "39", "38"]) {
    await p.goto(`${BASE}/tasks/${id}`, { waitUntil: "networkidle2", timeout: 60000 });
    await sleep(2000);
    const done = await p.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((node) =>
        (node.innerText || "").trim().includes("إلغاء الطلب"),
      );
      if (!button) return "no cancel button";
      button.scrollIntoView({ block: "center" });
      button.click();
      return "clicked";
    });
    await sleep(1500);
    // A confirm dialog, if the page asks one.
    const confirmed = await p.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((node) =>
        /^(أيو|أيوه|تأكيد|نعم|موافق|إلغاء الطلب)$/.test((node.innerText || "").trim()),
      );
      if (!button) return "no confirm";
      button.click();
      return "confirmed";
    });
    await sleep(2500);
    const state = await p.evaluate(() => document.body.innerText.split("\n").slice(0, 14).join(" | "));
    console.log(`task ${id}:`, done, "|", confirmed, "|", state.slice(0, 200));
  }
  await b.close();
})();
