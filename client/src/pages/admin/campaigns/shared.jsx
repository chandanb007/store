export const SEGMENTS = [
  { type: "all", label: "All customers" },
  { type: "buyers", label: "Customers who have ordered" },
  { type: "neverBought", label: "Customers who never ordered" },
  { type: "recentBuyers", label: "Ordered in the last ... days", days: 30, text: (d) => `Ordered in the last ${d} days` },
  { type: "lapsed", label: "Ordered before, but not in the last ... days", days: 90, text: (d) => `No order in the last ${d} days` },
  { type: "newCustomers", label: "Joined in the last ... days", days: 30, text: (d) => `Joined in the last ${d} days` },
];
export const audienceText = ({ type, days }) => {
  const segment = SEGMENTS.find((s) => s.type === type);
  return segment?.text ? segment.text(days) : segment?.label ?? type;
};
export const CHANNEL = { EMAIL: "Email", SMS: "SMS" };
export const PROVIDER = { outbox: "the outbox (nothing is really sent)", fast2sms: "Fast2SMS", msg91: "MSG91", twilio: "Twilio" };

const grey = "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300";
const green = "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300";
const blue = "bg-sky-100 text-sky-800 dark:bg-sky-950 dark:text-sky-300";
const amber = "bg-amber-100 text-amber-900 dark:bg-amber-950 dark:text-amber-300";
const red = "bg-red-100 text-red-800 dark:bg-red-950 dark:text-red-300";
const LABELS = {
  DRAFT: ["Draft", grey], SENDING: ["Sending", blue], PAUSED: ["Paused", amber], COMPLETED: ["Finished", green], CANCELLED: ["Stopped", grey],
};
export const RECIPIENT = {
  QUEUED: ["Waiting", grey], SENDING: ["Sending", blue], SENT: ["Sent", green], SAVED: ["In outbox", blue],
  FAILED: ["Failed", red], UNSURE: ["Not confirmed", amber], SKIPPED: ["Not sent", grey],
};
export const Badge = ({ status, recipient = false }) => {
  const [label, className] = (recipient ? RECIPIENT : LABELS)[status] ?? [status, grey];
  return <span className={`inline-block px-2 py-0.5 rounded-full text-xs font-semibold whitespace-nowrap ${className}`}>{label}</span>;
};
export const handled = (campaign) => campaign.total - campaign.counts.QUEUED - campaign.counts.SENDING;
export const customers = (n) => `${n.toLocaleString("en-IN")} customer${n === 1 ? "" : "s"}`;
export const when = (date) =>
  date ? new Intl.DateTimeFormat("en-IN", { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(new Date(date)) : "";
export const errorText = (err, fallback = "Something went wrong. Please try again.") => err.response?.data?.message || fallback;

export const Pages = ({ page, totalPages, onChange }) =>
  totalPages > 1 && (
    <div className="flex items-center justify-end gap-3 px-4 py-3 border-t border-stone-200 dark:border-stone-800 text-sm text-stone-600 dark:text-stone-300">
      <button type="button" disabled={page <= 1} onClick={() => onChange(page - 1)} className="font-semibold cursor-pointer disabled:opacity-40">Previous</button>
      <span>Page {page} of {totalPages}</span>
      <button type="button" disabled={page >= totalPages} onClick={() => onChange(page + 1)} className="font-semibold cursor-pointer disabled:opacity-40">Next</button>
    </div>
  );
