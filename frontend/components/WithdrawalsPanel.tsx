"use client";

import { useEffect, useState } from "react";
import { Alert, Button, Card, Input } from "@/components/ui";
import { RequestFailed, api } from "@/lib/client";
import { dateTime, money } from "@/lib/format";

type Withdrawal = {
  id: number;
  amount_piasters: number;
  state: "REQUESTED" | "PAID" | "REJECTED";
  instapay_address: string;
  reference: string;
  requested_at: string;
  decided_at: string | null;
  note: string;
};

type Payload = {
  available_piasters: number;
  instapay_address: string;
  rows: Withdrawal[];
};

const STATE_LABELS: Record<Withdrawal["state"], string> = {
  REQUESTED: "مستني التحويل",
  PAID: "اتحوّل",
  REJECTED: "اترفض ورجع للرصيد",
};

/**
 * Taking money out.
 *
 * The sentence that matters: asking holds the amount at once, so it cannot be
 * asked for twice; the platform transfers from its own InstaPay app and records
 * the reference. Nothing here says the money moves by itself.
 */
export function WithdrawalsPanel() {
  const [data, setData] = useState<Payload | null>(null);
  const [amount, setAmount] = useState("");
  const [address, setAddress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  function load() {
    api
      .get("/api/v1/me/withdrawals/")
      .then((payload) => {
        const next = payload as Payload;
        setData(next);
        setAddress((current) => current || next.instapay_address || "");
      })
      .catch(() => setData(null));
  }

  useEffect(load, []);

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await api.post("/api/v1/me/withdrawals/", {
        amount_egp: amount,
        instapay_address: address,
      });
      setAmount("");
      load();
    } catch (caught) {
      setError(caught instanceof RequestFailed ? caught.message : "طلب السحب ماحصلش. جرّب تاني.");
    } finally {
      setBusy(false);
    }
  }

  if (!data) return null;

  const available = money(data.available_piasters);

  return (
    <Card>
      <div className="flex items-end justify-between gap-3">
        <div>
          <h2 className="font-display text-base font-bold">السحب</h2>
          <p className="mt-1 text-[11px] leading-5 text-muted">
            تطلب المبلغ، وبيتحجز على طول عشان ميتسحبش مرتين، وبعدها احنا بنحوّله من إنستاباي ونسجّل
            رقم العملية.
          </p>
        </div>
        <p className="num shrink-0 text-xl font-bold text-brand-700">{available}</p>
      </div>

      {error ? (
        <div className="mt-3">
          <Alert tone="error">{error}</Alert>
        </div>
      ) : null}

      <form onSubmit={submit} className="mt-3 space-y-2">
        <div className="flex gap-2">
          <Input
            value={amount}
            onChange={(event) => setAmount(event.target.value)}
            inputMode="decimal"
            placeholder="المبلغ (ج.م)"
          />
          <Input
            value={address}
            onChange={(event) => setAddress(event.target.value)}
            placeholder="عنوان إنستاباي"
            dir="ltr"
          />
        </div>
        <Button type="submit" disabled={busy || !amount.trim() || !address.trim()}>
          {busy ? "بنبعت…" : "اطلب السحب"}
        </Button>
      </form>

      {data.rows.length > 0 ? (
        <ul className="mt-4 divide-y divide-line">
          {data.rows.map((row) => (
            <li key={row.id} className="flex items-start justify-between gap-3 py-2.5">
              <div className="min-w-0">
                <p className="text-sm font-semibold">{STATE_LABELS[row.state]}</p>
                <p className="mt-0.5 text-[11px] text-muted">
                  {dateTime(row.requested_at)}
                  {row.reference ? ` · رقم العملية ${row.reference}` : ""}
                  {row.note ? ` · ${row.note}` : ""}
                </p>
              </div>
              <p className="num shrink-0 text-sm font-bold">{money(row.amount_piasters)}</p>
            </li>
          ))}
        </ul>
      ) : (
        <p className="mt-3 text-xs text-muted">لسه مطلبتش سحب.</p>
      )}
    </Card>
  );
}
