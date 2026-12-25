const crypto = require("crypto");
const puppeteer = require("puppeteer-core");

const BASE = process.env.BASE || "http://127.0.0.1:3000";
const OUT = "/downloads";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// An independent TOTP implementation (RFC 6238) so the server is not grading
// its own code: this is Node's crypto, the server's is Python's hmac.
function base32Decode(input) {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const clean = input.replace(/=+$/, "").toUpperCase().replace(/\s/g, "");
  let bits = 0;
  let value = 0;
  const out = [];
  for (const char of clean) {
    const index = alphabet.indexOf(char);
    if (index === -1) throw new Error("bad base32");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 0xff);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

function totp(secret) {
  const counter = Math.floor(Date.now() / 1000 / 30);
  const buf = Buffer.alloc(8);
  buf.writeUInt32BE(Math.floor(counter / 2 ** 32), 0);
  buf.writeUInt32BE(counter >>> 0, 4);
  const digest = crypto.createHmac("sha1", base32Decode(secret)).update(buf).digest();
  const offset = digest[digest.length - 1] & 0x0f;
  const code = (digest.readUInt32BE(offset) & 0x7fffffff) % 1e6;
  return String(code).padStart(6, "0");
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${name}.png` });
  console.log("shot", name);
}

async function login(page, phone, password) {
  await page.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await page.type("#phone", phone);
  await page.type("#password", password);
  await page.click("button[type=submit]");
  await sleep(4000);
}

(async () => {
  const browser = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const page = await browser.newPage();
  await page.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });

  await login(page, "01000000002", "DemoPass!2026");
  await page.goto(`${BASE}/settings/security`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(2500);

  const started = await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("شغّل التحقق"));
    if (!button) return false;
    button.click();
    return true;
  });
  console.log("started:", started);
  await sleep(3000);
  await shot(page, "totp-1-enroll");

  const secret = await page.evaluate(() => {
    const node = [...document.querySelectorAll("span")].find((s) => /^[A-Z2-7]{16,}$/.test(s.textContent.trim()));
    return node ? node.textContent.trim() : null;
  });
  console.log("secret:", secret);
  const code = totp(secret);
  console.log("node-generated code:", code);

  await page.type("#confirm-code", code);
  await page.evaluate(() => {
    const button = [...document.querySelectorAll("button")].find((b) => b.textContent.includes("أكد وشغّله"));
    if (button) button.click();
  });
  await sleep(3500);
  await shot(page, "totp-2-recovery");

  const enrolled = await page.evaluate(() => document.body.innerText.includes("مفعّل"));
  console.log("enrolled:", enrolled);

  // Staff login: password accepted, then the code prompt.
  const staff = await browser.newPage();
  await staff.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await login(staff, "010000000099", "StaffDemo!2026");
  await sleep(1500);
  await shot(staff, "totp-3-staff-code");

  await browser.close();
})();
