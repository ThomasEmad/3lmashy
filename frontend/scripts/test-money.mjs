/**
 * One price per task, everywhere. Run with: node scripts/test-money.mjs
 *
 * The case that started this: a task with a 51.00 budget whose agreed price is
 * 60.00, completed. The customer paid 60.00, so every money field he reads has
 * to say 60.00 and has to call it the agreed amount, not the budget.
 */
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import assert from "node:assert/strict";
import test from "node:test";

const out = mkdtempSync(path.join(tmpdir(), "money-"));
execFileSync("npx", ["tsc", "lib/money.ts", "--outDir", out, "--module", "commonjs", "--target", "es2022", "--skipLibCheck"], {
  stdio: "inherit",
  cwd: process.cwd(),
});
const require = createRequire(import.meta.url);
const { taskPrice, customerTotal } = require(path.join(out, "money.js"));

const agreedTask = {
  budget_piasters: 5100,
  agreed_amount_piasters: 6000,
  order_value_piasters: 5100,
  approved_purchase_amount_piasters: 0,
  service_fee_piasters: 0,
  commission_piasters: 1500,
};

const openTask = {
  budget_piasters: 5100,
  agreed_amount_piasters: null,
  order_value_piasters: 5100,
  approved_purchase_amount_piasters: 0,
  service_fee_piasters: 0,
  commission_piasters: 0,
};

test("the customer reads the agreed amount once an offer is accepted", () => {
  const price = taskPrice(agreedTask, "customer");
  assert.equal(price.value, 6000);
  assert.equal(price.label, "الإجمالي اللي هتدفعه");
  assert.notEqual(price.label, "الميزانية");
});

test("the executor reads the agreed amount too", () => {
  const price = taskPrice(agreedTask, "executor");
  assert.equal(price.value, 6000);
  assert.equal(price.label, "سعر المشوار");
});

test("the commission never moves the customer's number", () => {
  assert.equal(customerTotal(agreedTask), 6000);
  assert.equal(customerTotal({ ...agreedTask, commission_piasters: 0 }), 6000);
});

test("purchase money and the fee are part of what he pays", () => {
  assert.equal(customerTotal({ ...agreedTask, approved_purchase_amount_piasters: 2000 }), 8000);
  assert.equal(customerTotal({ ...agreedTask, service_fee_piasters: 500 }), 6500);
});

test("before an offer the budget is the only number, and it is called a budget", () => {
  const price = taskPrice(openTask, "customer");
  assert.equal(price.value, 5100);
  assert.equal(price.label, "الميزانية");
  assert.equal(taskPrice(openTask, "executor").label, "الميزانية");
});
