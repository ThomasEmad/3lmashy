/**
 * Publishes a task the way a person does, from a place the map names, and
 * photographs what the record and the card say afterwards.
 *
 * The point of the run: the picker's search returns a place's own name, the pin
 * carries it into the task, and every screen reads it back as the name with the
 * street under it. One script, three shots, the same published task.
 */
const puppeteer = require("puppeteer-core");
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const BASE = process.env.SITE || "https://3lmashy.vercel.app";
const TAG = process.env.TAG || "place-name";
const PICKUP_QUERY = process.env.PICKUP_QUERY || "صيدلية";
const DEST_QUERY = process.env.DEST_QUERY || "مسجد";

async function clickText(p, text, { nth = 0, scope = "button" } = {}) {
  const clicked = await p.evaluate(
    (needle, n, tag) => {
      const nodes = [...document.querySelectorAll(tag)].filter(
        (node) => (node.innerText || "").trim().includes(needle) && node.offsetParent !== null,
      );
      const target = nodes[n];
      if (!target) return false;
      target.scrollIntoView({ block: "center" });
      target.click();
      return true;
    },
    text,
    nth,
    scope,
  );
  if (!clicked) throw new Error(`no ${scope} matching "${text}" (#${nth})`);
}

/** Search the map for a place and confirm whatever the first hit is. */
async function pickPlace(p, query) {
  await clickText(p, "حدد على الخريطة");
  await sleep(2500);
  await clickText(p, "مش لاقي المكان؟ دوّر عليه بالاسم");
  await sleep(400);
  const input = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  if (!input) throw new Error("search input never appeared");
  await input.click();
  await input.type(query, { delay: 40 });
  await clickText(p, "دوّر");
  await sleep(3000);
  // The first hit: the search results are buttons inside the list.
  const hit = await p.evaluate(() => {
    const item = document.querySelector("ul.max-h-36 li button");
    if (!item) return null;
    const text = item.innerText.replace(/\n+/g, " · ");
    item.scrollIntoView({ block: "center" });
    item.click();
    return text;
  });
  if (!hit) throw new Error(`search for "${query}" returned nothing`);
  await sleep(2500);
  // What the sheet says under the pin, before it is confirmed.
  const under = await p.evaluate(() => {
    const sheet = document.querySelector('[role="dialog"]');
    return sheet ? sheet.innerText.split("\n").slice(-14).join(" | ") : "";
  });
  await clickText(p, "أكد المكان ده");
  await sleep(1200);
  return { hit, under };
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  const p = await (await b.createBrowserContext()).newPage();
  p.on("console", (m) => {
    if (m.type() === "error") console.log("PAGE ERROR:", m.text().slice(0, 200));
  });
  await p.setViewport({ width: 390, height: 844, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2", timeout: 60000 });
  await p.type("#phone", "01000000021");
  await p.type("#password", "MashyTest!2026");
  await p.click("button[type=submit]");
  await sleep(4000);

  await p.goto(`${BASE}/tasks/new`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(2500);

  // Category: the first one offered.
  await p.evaluate(() => {
    const first = document.querySelector("button[aria-pressed]");
    first?.click();
  });
  await sleep(1200);
  await p.type("#title", "شنطة ملابس من الصيدلية للجامع");

  const pickup = await pickPlace(p, PICKUP_QUERY);
  await p.screenshot({ path: `/downloads/${TAG}-pickup.png` });
  console.log("pickup hit:", pickup.hit);
  console.log("pickup sheet:", pickup.under);

  // The second picker's button reads the same until a pin exists.
  await clickText(p, "حدد على الخريطة");
  await sleep(2500);
  await clickText(p, "مش لاقي المكان؟ دوّر عليه بالاسم");
  await sleep(400);
  const input2 = await p.$('input[placeholder="اكتب اسم شارع أو مكان"]');
  await input2.click();
  await input2.type(DEST_QUERY, { delay: 40 });
  await clickText(p, "دوّر");
  await sleep(3000);
  const hit2 = await p.evaluate(() => {
    const item = document.querySelector("ul.max-h-36 li button");
    if (!item) return null;
    const text = item.innerText.replace(/\n+/g, " · ");
    item.click();
    return text;
  });
  console.log("destination hit:", hit2);
  await sleep(2500);
  await clickText(p, "أكد المكان ده");
  await sleep(1200);

  await p.type("#weight", "3");
  await sleep(2500);

  // Any required question the chosen category asks, answered plainly.
  const empties = await p.evaluate(() =>
    [...document.querySelectorAll("input[required]")]
      .filter((el) => !el.value && el.id && !["title", "weight", "budget"].includes(el.id))
      .map((el) => ({ id: el.id, numeric: el.inputMode === "numeric" || el.inputMode === "decimal" })),
  );
  for (const field of empties) {
    await p.click(`#${field.id}`);
    await p.type(`#${field.id}`, field.numeric ? "1" : "شنطة ملابس");
  }
  await p.click("#budget");
  await p.type("#budget", "75");
  await sleep(1500);

  // What the form itself says the two places are, before publishing.
  const formText = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  const pickupLine = formText.split("مكان الاستلام")[1]?.split("توصل فين")[0] ?? "";
  const destLine = formText.split("توصل فين؟")[1]?.split("وزن الحاجة")[0] ?? "";
  console.log("form pickup:", pickupLine.slice(0, 120));
  console.log("form destination:", destLine.slice(0, 120));
  await p.screenshot({ path: `/downloads/${TAG}-form.png`, fullPage: true });

  await clickText(p, "اطلب");
  await sleep(7000);
  const url = p.url();
  console.log("after publish:", url);
  const body = await p.evaluate(() => document.body.innerText.replace(/\n+/g, " | "));
  if (!/\/tasks\/\d+/.test(url)) {
    console.log("PUBLISH FAILED, page says:", body.slice(0, 500));
    await p.screenshot({ path: `/downloads/${TAG}-failed.png` });
    await b.close();
    return;
  }

  // The details page: التفاصيل holds the two ends of the route.
  await p.evaluate(() => {
    const heading = [...document.querySelectorAll("h2")].find((h) => h.innerText.trim() === "التفاصيل");
    heading?.scrollIntoView({ block: "start" });
  });
  await sleep(1200);
  await p.evaluate(() => window.scrollBy(0, -60));
  await sleep(600);
  await p.screenshot({ path: `/downloads/${TAG}-details.png` });
  console.log("details:", (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 900));

  // And the card in طلباتي.
  await p.goto(`${BASE}/tasks`, { waitUntil: "networkidle2", timeout: 60000 });
  await sleep(3000);
  await p.screenshot({ path: `/downloads/${TAG}-card.png` });
  console.log("card:", (await p.evaluate(() => document.body.innerText)).replace(/\n+/g, " | ").slice(0, 700));
  console.log("TASK_URL", url);
  await b.close();
})();
