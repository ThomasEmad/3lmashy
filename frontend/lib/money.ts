/**
 * One price per task, everywhere.
 *
 * Once an offer is accepted the agreed amount is the only price of that task;
 * before that the budget is the only number, and it says it is a budget. The
 * customer's figure is what he pays — the agreed amount plus any approved
 * purchase money and the site fee — and the executor's figure is what the trip
 * is worth to him. The site's commission comes out of the executor's side and
 * never moves the customer's number.
 */
import type { Task } from "./types";

export type Money = { label: string; value: number };

export function agreedOrBudget(task: Task): { value: number; agreed: boolean } {
  const agreed = task.agreed_amount_piasters;
  if (agreed != null) return { value: agreed, agreed: true };
  return { value: task.budget_piasters, agreed: false };
}

/** What the customer pays: the price plus any purchase money and the fee. */
export function customerTotal(task: Task): number {
  const { value } = agreedOrBudget(task);
  return value + (task.approved_purchase_amount_piasters ?? 0) + (task.service_fee_piasters ?? 0);
}

/** The site's cut of an amount, at the task's own rate. Rounded the same way
 *  the server rounds, so a line the page works out matches the stored one. */
export function commissionOn(amountPiasters: number, rateBps?: number): number {
  if (!rateBps || amountPiasters <= 0) return 0;
  return Math.round((amountPiasters * rateBps) / 10_000);
}

/** What the executor keeps from an amount, after the site's cut. */
export function netAfterCommission(amountPiasters: number, rateBps?: number): number {
  return amountPiasters - commissionOn(amountPiasters, rateBps);
}

/** The one number a card shows, named by which side is reading it. */
export function taskPrice(task: Task, viewer?: "customer" | "executor" | null): Money {
  const { value, agreed } = agreedOrBudget(task);
  if (viewer === "customer") {
    return {
      label: agreed ? "الإجمالي اللي هتدفعه" : "الميزانية",
      value: customerTotal(task),
    };
  }
  return {
    label: agreed ? "سعر المشوار" : "الميزانية",
    value,
  };
}
