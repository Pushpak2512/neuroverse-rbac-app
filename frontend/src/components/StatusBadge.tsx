import type { AccountStatus } from "../types";

const STATUS_STYLES: Record<AccountStatus, string> = {
  active: "bg-emerald-50 text-emerald-700 ring-emerald-600/20",
  inactive: "bg-slate-100 text-slate-700 ring-slate-500/20",
  suspended: "bg-rose-50 text-rose-700 ring-rose-600/20",
};

export default function StatusBadge({ status }: { status: AccountStatus }) {
  const style = STATUS_STYLES[status] || STATUS_STYLES.inactive;
  return (
    <span
      className={`inline-flex items-center rounded-full px-2.5 py-0.5 text-xs font-semibold capitalize ring-1 ring-inset ${style}`}
    >
      {status}
    </span>
  );
}
