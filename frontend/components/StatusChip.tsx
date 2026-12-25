import { STATUS_LABELS, STATUS_TONE } from "@/lib/format";
import { Chip } from "./ui";

export function StatusChip({ status }: { status: string }) {
  return (
    <Chip className={STATUS_TONE[status] ?? "bg-line/70 text-ink-soft"}>
      {STATUS_LABELS[status] ?? status}
    </Chip>
  );
}
