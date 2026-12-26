"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useState } from "react";
import { Button, Input, Select } from "@/components/ui";

//: "الأحدث" sat next to a date filter and read as "الأحد", the day. Nothing
//: here narrows the list until someone chooses: the empty value means no filter.
const SORTS = [
  { value: "", label: "الأجدد" },
  { value: "cheapest", label: "الأرخص الأول" },
  { value: "dearest", label: "الأغلى الأول" },
];

//: One bar, three questions: what is it, when is it, and how much. Everything
//: else is a detail the list can do without until someone asks for it.
export function TaskFilters({ basePath = "/available" }: { basePath?: string }) {
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState(params.get("q") ?? "");
  const [sort, setSort] = useState(params.get("sort") ?? "");
  const [when, setWhen] = useState(params.get("scheduled") ?? "");

  function apply(event: React.FormEvent) {
    event.preventDefault();
    const next = new URLSearchParams();
    if (query.trim()) next.set("q", query.trim());
    if (sort) next.set("sort", sort);
    if (when) next.set("scheduled", when);
    router.push(`${basePath}${next.toString() ? `?${next.toString()}` : ""}`);
  }

  function clear() {
    setQuery("");
    setSort("");
    setWhen("");
    router.push(basePath);
  }

  const active = Boolean(query || sort || when);

  return (
    <form onSubmit={apply} className="card mb-5 space-y-3 p-4">
      <Input
        value={query}
        onChange={(event) => setQuery(event.target.value)}
        placeholder="دوّر بالاسم أو بالمنطقة"
        aria-label="دوّر في المشاوير"
      />
      <div className="grid grid-cols-2 gap-2">
        <Select value={when} onChange={(event) => setWhen(event.target.value)} aria-label="الميعاد">
          <option value="">كل الأوقات</option>
          <option value="now">دلوقتي</option>
          <option value="later">بميعاد</option>
        </Select>
        <Select value={sort} onChange={(event) => setSort(event.target.value)} aria-label="الترتيب">
          {SORTS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </Select>
      </div>
      <div className="flex gap-2">
        <Button type="submit" className="flex-1">
          دوّر
        </Button>
        {active ? (
          <Button type="button" variant="secondary" onClick={clear}>
            امسح
          </Button>
        ) : null}
      </div>
    </form>
  );
}
