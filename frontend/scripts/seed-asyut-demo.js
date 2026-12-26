const puppeteer = require("puppeteer-core");
const BASE = "https://3lmashy.vercel.app";
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

//: Real Asyut places, spread over the districts a person would name, plus two a
//: few kilometres out so the radius control has something to do.
const TASKS = [
  {
    title: "دوا من صيدلية النور في الوليدية",
    description: "روشتة بسيطة، الصيدلية على ناصية شارع الجمهورية. محتاج الدوا النهاردة.",
    from: ["الوليدية، أسيوط", 27.1806, 31.1743],
    to: ["شارع الجمهورية، أسيوط", 27.1832, 31.1798],
    category: "delivery", weight: 2, size: "SMALL", budget: 35,
  },
  {
    title: "شنطة هدوم من سادس لجامعة أسيوط",
    description: "شنطة هدوم طالبة، محتاجة توصل قبل المحاضرة الصبح.",
    from: ["سادس، أسيوط", 27.1861, 31.183],
    to: ["جامعة أسيوط، الوليدية", 27.1828, 31.1707],
    category: "delivery", weight: 6, size: "MEDIUM", budget: 55,
  },
  {
    title: "مستندات من الجامعة لمكتبة المدينة",
    description: "ظرف مستندات، مهم يوصلك من غير ما يتني.",
    from: ["جامعة أسيوط، الوليدية", 27.1828, 31.1707],
    to: ["وسط البلد، أسيوط", 27.1789, 31.1856],
    category: "delivery", weight: 3, size: "SMALL", budget: 40,
  },
  {
    title: "خضار وفاكهة من سوق الأربعين",
    description: "طبقين خضار وفاكهة، السوق زحمة النهاردة ومحتاج حد يجيبهم.",
    from: ["سوق الأربعين، أسيوط", 27.1938, 31.1886],
    to: ["سادس، أسيوط", 27.1861, 31.183],
    category: "purchase-and-deliver", weight: 12, size: "MEDIUM", budget: 75,
  },
  {
    title: "كارتون مستلزمات من الأربعين للوليدية",
    description: "كارتون مستلزمات بيت، تقيل شوية ومحتاج عربية.",
    from: ["سوق الأربعين، أسيوط", 27.1938, 31.1886],
    to: ["الوليدية، أسيوط", 27.1806, 31.1743],
    category: "purchase-and-deliver", weight: 18, size: "LARGE", budget: 140,
  },
  {
    title: "مكنة قهوة من سوق الجمعة",
    description: "مكنة قهوة مستعملة، تقيلة ومحتاج حد يشيلها بحرص.",
    from: ["سوق الجمعة، أسيوط", 27.2016, 31.1795],
    to: ["الوليدية، أسيوط", 27.1806, 31.1743],
    category: "custom", weight: 22, size: "LARGE", budget: 300, custom: true,
  },
  {
    title: "ملابس من محل في الجامعة",
    description: "طلب من محل ملابس، محتاجه بكرة الصبح.",
    from: ["شارع الجامعة، أسيوط", 27.1843, 31.1698],
    to: ["سادس، أسيوط", 27.1861, 31.183],
    category: "purchase-and-deliver", weight: 5, size: "MEDIUM", budget: 60, tomorrow: true,
  },
  {
    title: "طلبية سوبر ماركت من الأربعين",
    description: "شنطة بقالة، فيها حاجات تقيلة زي المية والزيت.",
    from: ["سوق الأربعين، أسيوط", 27.1938, 31.1886],
    to: ["الوليدية، أسيوط", 27.1806, 31.1743],
    category: "purchase-and-deliver", weight: 9, size: "MEDIUM", budget: 70,
  },
  {
    title: "مشوار توصيل من الأربعين للوليدية",
    description: "أي حاجة تتبعت من الأربعين لحد الوليدية، مستعجل.",
    from: ["سوق الأربعين، أسيوط", 27.1938, 31.1886],
    to: ["الوليدية، أسيوط", 27.1806, 31.1743],
    category: "errand", weight: 4, size: "SMALL", budget: 45,
  },
  {
    title: "كيس دقيق من موشا",
    description: "كيس دقيق من مفرق موشا، محتاج حد رايح في السكة.",
    from: ["موشا، أسيوط", 27.216, 31.13],
    to: ["الوليدية، أسيوط", 27.1806, 31.1743],
    category: "purchase-and-deliver", weight: 15, size: "MEDIUM", budget: 90,
  },
];

/** The fields each category asks for, in the words a person would type. */
function categoryData(task) {
  if (task.category === "delivery") return { item_description: task.title, is_fragile: false };
  if (task.category === "purchase-and-deliver")
    return { item_description: task.description, store_name: task.from[0].split("،")[0] };
  if (task.category === "errand") return { errand_description: task.description };
  return { task_details: task.description };
}

async function login(b, phone, password) {
  const ctx = await b.createBrowserContext();
  const p = await ctx.newPage();
  await p.goto(`${BASE}/login`, { waitUntil: "networkidle2" });
  await p.type("#phone", phone);
  await p.type("#password", password);
  await p.click("button[type=submit]");
  await sleep(3500);
  return p;
}

async function post(p, path, body) {
  return p.evaluate(
    async (path, body) => {
      const csrf = document.cookie.split("; ").find((c) => c.startsWith("csrftoken="))?.split("=")[1] ?? "";
      const r = await fetch(path, {
        method: "POST",
        headers: { "Content-Type": "application/json", "X-CSRFToken": csrf },
        credentials: "include",
        body: JSON.stringify(body),
      });
      const text = await r.text();
      try {
        return { status: r.status, body: JSON.parse(text) };
      } catch {
        return { status: r.status, body: text };
      }
    },
    path,
    body,
  );
}

(async () => {
  const b = await puppeteer.launch({
    executablePath: "/usr/bin/google-chrome",
    headless: "new",
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });

  const customer = await login(b, "01000000021", "MashyTest!2026");
  const cats = await customer.evaluate(async () => {
    const r = await fetch("/api/v1/categories/", { credentials: "include" });
    return r.json();
  });
  const bySlug = new Map((cats.results ?? cats).map((c) => [c.slug, c.id]));
  console.log("categories:", [...bySlug.keys()].join(","));

  const created = [];
  for (const task of TASKS) {
    const payload = {
      category: bySlug.get(task.category),
      title: task.title,
      description: task.description,
      delivery_notes: "",
      pickup_address: task.from[0],
      pickup_lat: task.from[1],
      pickup_lng: task.from[2],
      destination_address: task.to[0],
      destination_lat: task.to[1],
      destination_lng: task.to[2],
      weight_kg: task.weight,
      size_class: task.size,
      budget_egp: task.budget.toFixed(2),
      scheduled_at: task.tomorrow ? new Date(Date.now() + 86400000 + 3 * 3600000).toISOString() : null,
      is_custom_request: Boolean(task.custom),
      category_data: categoryData(task),
    };
    const made = await post(customer, "/api/v1/tasks/", payload);
    if (made.status !== 201) {
      console.log("CREATE FAILED", task.title, made.status, JSON.stringify(made.body).slice(0, 200));
      continue;
    }
    const id = made.body.id ?? made.body.task?.id;
    const published = await post(customer, `/api/v1/tasks/${id}/publish/`, {});
    console.log(id, published.status === 200 ? "published" : `publish ${published.status}`, task.title);
    created.push(id);
  }

  //: A few offers, so the map and عروضي are not all empty: two executors bid on
  //: the first two tasks and nothing else.
  const executor = await login(b, "01000000031", "Exec1Test!2026");
  for (const [index, id] of created.slice(0, 2).entries()) {
    const offer = await post(executor, `/api/v1/tasks/${id}/offers/`, {
      amount_egp: (40 + index * 15).toFixed(2),
      message: "أنا في السكة دي كل يوم، أقدر أوصلها بسرعة.",
      eta_minutes: 45,
    });
    console.log("offer", id, offer.status);
  }

  console.log("created ids:", created.join(","));
  await b.close();
})();
