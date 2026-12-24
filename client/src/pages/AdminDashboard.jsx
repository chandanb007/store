import React,{ useCallback,useEffect,useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { AdminLink as Link } from '../components/AdminLink.jsx';
import {
  RefreshCw,
  Clock,
  PackageCheck,
  Undo2,
  Package,
  Truck,
  AlertTriangle,
  CreditCard,
  Banknote,
  Boxes,
  PackageX,
  CheckCircle2,
  Target,
  Pencil,
  ArrowUpRight,
  Loader2,
  CalendarRange,
} from 'lucide-react';
import { Avatar } from '../components/Avatar.jsx';
import { useApp } from '../contexts/AppContext.jsx';
import * as dashboardService from '../services/admin/dashboardService.js';
import {
  VizStyle,
  Kpi,
  KpiGrid,
  Section,
  ChartOrTable,
  DataTable,
  TrendArea,
  BarList,
  StockState,
  Empty,
  money,
  num,
  periodLabel,
  dateTime,
} from './admin/reports/ui.jsx';
import { StatusBadge,formatStatus } from './admin/order/Update.jsx';

const RANGES = [
  ["today","Today"],
  ["7d","7 days"],
  ["30d","30 days"],
  ["month","This month"],
  ["90d","90 days"],
  ["12m","12 months"],
];
const REFRESH_MS = 2 * 60 * 1000;

const greeting = () => {
  const hour = new Date().getHours();
  return hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening";
};

const ago = (iso,now) => {
  if (!iso) return "";
  const minutes = Math.floor((now - new Date(iso)) / 60000);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  return dateTime(iso);
};

const shortDate = (iso) =>
  new Date(iso).toLocaleDateString("en-IN",{ day: "numeric",month: "short",year: "numeric" });

const PAYMENT_LABELS = { COD: "Cash on delivery",RAZORPAY: "Razorpay",STRIPE: "Stripe",PAYPAL: "PayPal",UNKNOWN: "Not recorded" };

/* ---------------------------------------------------------- Needs attention */

// A to-do tile: the count, what it means, and a link to the filtered list.
const Task = ({ icon: Icon,count,label,detail,to,tone = "warn" }) => {
  // "info" tiles (e.g. in transit) are progress, not problems: never highlighted.
  const clear = !count || tone === "info";
  return (
    <Link
      to={to}
      className={`group flex items-start gap-3 p-3.5 rounded-xl border transition ${clear
        ? "border-stone-200 dark:border-stone-800 hover:border-stone-300 dark:hover:border-stone-700"
        : tone === "bad"
          ? "border-red-200 bg-red-50/60 dark:border-red-900/60 dark:bg-red-950/20 hover:border-red-300"
          : "border-amber-200 bg-amber-50/60 dark:border-amber-900/50 dark:bg-amber-950/20 hover:border-amber-300"
        }`}
    >
      <span className={`p-2 rounded-lg shrink-0 ${clear
        ? "bg-stone-100 text-stone-500 dark:text-stone-400 dark:bg-stone-800"
        : tone === "bad"
          ? "bg-red-100 text-red-700 dark:bg-red-900/40 dark:text-red-300"
          : "bg-amber-100 text-amber-800 dark:bg-amber-900/40 dark:text-amber-300"
        }`}>
        <Icon className="w-4 h-4" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="flex items-baseline gap-2">
          <span className={`text-xl font-bold tabular-nums ${!count ? "text-stone-500 dark:text-stone-400" : "text-stone-900 dark:text-stone-100"}`}>{num(count)}</span>
          <span className="text-xs font-semibold text-stone-700 dark:text-stone-200 truncate">{label}</span>
        </span>
        <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">
          {!count ? <span className="inline-flex items-center gap-1"><CheckCircle2 className="w-3 h-3 text-emerald-600" /> All clear</span> : detail}
        </span>
      </span>
      <ArrowUpRight className="w-4 h-4 text-stone-300 group-hover:text-stone-500 shrink-0" />
    </Link>
  );
};

/* -------------------------------------------------------------- Monthly goal */

const GoalCard = ({ goal,onSaved }) => {
  const { addNotification } = useApp();
  const [editing,setEditing] = useState(false);
  const [value,setValue] = useState("");
  const [saving,setSaving] = useState(false);
  const monthName = new Date(`${goal.month}-01T00:00:00`).toLocaleDateString("en-IN",{ month: "long",year: "numeric" });

  const startEdit = () => {
    setValue(goal.target ? String(goal.target) : "");
    setEditing(true);
  };

  const save = async (event) => {
    event.preventDefault();
    const target = value.trim() === "" ? null : Number(value.replace(/[,\s₹]/g,""));
    if (target !== null && (!Number.isInteger(target) || target < 1)) {
      addNotification("error","Enter the goal as a whole number of rupees, e.g. 500000.");
      return;
    }
    setSaving(true);
    try {
      const response = await dashboardService.saveGoal(target);
      addNotification("success",response.data.message);
      setEditing(false);
      onSaved(response.data.data);
    } catch (error) {
      addNotification("error",error.response?.data?.message || "Unable to save the goal.");
    } finally {
      setSaving(false);
    }
  };

  const progress = goal.progress ?? 0;
  const projected = goal.projectedProgress ?? 0;
  const reached = goal.target && goal.revenue >= goal.target;
  const onTrack = goal.target && projected >= 100;

  return (
    <Section
      title={`${monthName} goal`}
      description="Sales this calendar month, whatever range is picked above."
      actions={!editing && (
        <button type="button" onClick={startEdit} className="inline-flex items-center gap-1 px-2 py-1 rounded-lg text-xs font-semibold text-stone-500 dark:text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800">
          <Pencil className="w-3 h-3" /> {goal.target ? "Edit" : "Set goal"}
        </button>
      )}
    >
      {editing ? (
        <form onSubmit={save} className="space-y-3">
          <label htmlFor="goal-input" className="block text-xs font-semibold text-stone-600 dark:text-stone-300 capitalize">Monthly sales goal (₹)</label>
          <input
            id="goal-input"
            autoFocus
            inputMode="numeric"
            value={value}
            onChange={(e) => setValue(e.target.value)}
            placeholder="e.g. 500000 — leave empty to remove"
            className="w-full px-3 py-2 text-sm rounded-lg border border-stone-200 dark:border-stone-700 bg-stone-50 dark:bg-stone-800 text-stone-900 dark:text-stone-100 outline-none focus:ring-2 focus:ring-gold-500/30"
          />
          <div className="flex justify-end gap-2">
            <button type="button" onClick={() => setEditing(false)} className="px-3 py-1.5 rounded-lg text-xs font-semibold text-stone-600 dark:text-stone-300 border border-stone-200 dark:border-stone-700">Cancel</button>
            <button type="submit" disabled={saving} className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-gold-500 hover:bg-gold-600 text-stone-950 disabled:opacity-60">
              {saving && <Loader2 className="w-3 h-3 animate-spin" />} Save goal
            </button>
          </div>
        </form>
      ) : goal.target ? (
        <div className="space-y-3">
          <div className="flex items-baseline justify-between gap-2">
            <span className="text-2xl font-bold tabular-nums text-stone-900 dark:text-stone-100">{money(goal.revenue)}</span>
            <span className="text-xs text-stone-500 dark:text-stone-400">of {money(goal.target)}</span>
          </div>
          <div
            className="relative h-3 rounded-full bg-stone-100 dark:bg-stone-800 overflow-hidden"
            role="progressbar"
            aria-valuemin={0}
            aria-valuemax={100}
            aria-valuenow={Math.min(progress,100)}
            aria-label="Progress to monthly goal"
          >
            {/* Projected month-end, lighter, behind the actual progress */}
            <div className="absolute inset-y-0 left-0 rounded-full opacity-30" style={{ width: `${Math.min(projected,100)}%`,background: "var(--series-1)" }} />
            <div className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${Math.min(progress,100)}%`,background: "var(--series-1)" }} />
          </div>
          <div className="flex justify-between text-xs text-stone-500 dark:text-stone-400">
            <span><strong className="text-stone-800 dark:text-stone-200">{progress}%</strong> reached</span>
            <span>{goal.daysLeft} day{goal.daysLeft === 1 ? "" : "s"} left</span>
          </div>
          <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-stone-100 dark:border-stone-800 text-xs">
            <div>
              <dt className="text-stone-500 dark:text-stone-400">Projected month-end</dt>
              <dd className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">{money(goal.projected)} <span className="font-normal text-stone-500 dark:text-stone-400">({projected}%)</span></dd>
            </div>
            <div>
              <dt className="text-stone-500 dark:text-stone-400">{reached ? "Status" : "Needed per day"}</dt>
              <dd className="font-semibold tabular-nums text-stone-800 dark:text-stone-200">{reached ? "Goal reached" : money(goal.neededPerDay)}</dd>
            </div>
          </dl>
          <p className={`flex items-center gap-1.5 text-xs font-semibold ${reached || onTrack ? "text-emerald-700 dark:text-emerald-400" : "text-amber-700 dark:text-amber-400"}`}>
            {reached || onTrack ? <CheckCircle2 className="w-3.5 h-3.5" /> : <AlertTriangle className="w-3.5 h-3.5" />}
            {reached ? "Goal reached this month." : onTrack ? "On track at the current pace." : "Behind pace for this month."}
          </p>
        </div>
      ) : (
        <div className="text-center py-6 space-y-3">
          <Target className="w-8 h-8 mx-auto text-stone-300" />
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {money(goal.revenue)} sold so far this month. Set a goal to track progress here and in the sidebar.
          </p>
          <button type="button" onClick={startEdit} className="px-3 py-1.5 rounded-lg text-xs font-bold bg-gold-500 hover:bg-gold-600 text-stone-950">Set a monthly goal</button>
        </div>
      )}
    </Section>
  );
};

/* --------------------------------------------------------------------- Page */

export const AdminDashboard = () => {
  const { currentUser } = useApp();
  const [searchParams,setSearchParams] = useSearchParams();
  const range = RANGES.some(([key]) => key === searchParams.get("range")) ? searchParams.get("range") : "30d";
  const [data,setData] = useState(null);
  const [loading,setLoading] = useState(true);
  const [error,setError] = useState("");
  const [now,setNow] = useState(() => new Date());

  const load = useCallback(async (quiet = false) => {
    if (!quiet) setLoading(true);
    setError("");
    try {
      const response = await dashboardService.getOverview(range);
      setData(response.data.data);
    } catch (err) {
      setError(err.response?.data?.message || "Couldn't load the overview. Check the server is running.");
    } finally {
      setLoading(false);
    }
  },[range]);

  useEffect(() => {
    load();
  },[load]);

  // Refresh quietly every 2 minutes while the tab is visible, and when it comes back into view.
  useEffect(() => {
    const tick = () => {
      setNow(new Date());
      if (document.visibilityState === "visible") load(true);
    };
    const timer = setInterval(tick,REFRESH_MS);
    const onVisible = () => document.visibilityState === "visible" && tick();
    const clock = setInterval(() => setNow(new Date()),30000);
    document.addEventListener("visibilitychange",onVisible);
    return () => {
      clearInterval(timer);
      clearInterval(clock);
      document.removeEventListener("visibilitychange",onVisible);
    };
  },[load]);

  const setRange = (key) => {
    const next = new URLSearchParams(searchParams);
    next.set("range",key);
    setSearchParams(next,{ replace: true });
  };

  const k = data?.kpis;
  const a = data?.attention;
  const bucket = data?.range.bucket;
  const noSales = data && k.orders.value === 0 && k.cancelled.value === 0;
  const rangeText = data
    ? range === "today"
      ? "Today so far, compared with yesterday up to the same time"
      : `${shortDate(data.range.from)} – ${shortDate(data.range.to)}, compared with the ${range === "month" ? "same days last month" : "period just before"}`
    : "";

  return (
    <div className="space-y-6">
      <VizStyle />

      {/* Header */}
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 ">
        <div>
          <p className="text-xs text-stone-500 dark:text-stone-400">
            {greeting()}{currentUser?.firstName ? `, ${currentUser.firstName}` : ""} · {now.toLocaleDateString("en-IN",{ weekday: "long",day: "numeric",month: "long" })}
          </p>
          <h1 className="font-serif text-xl sm:text-2xl font-bold text-stone-900 dark:text-stone-100">Stats Overview</h1>
          <p className="text-xs text-stone-500 dark:text-stone-400 mt-0.5">{rangeText}</p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <div className="flex rounded-xl border border-stone-200 dark:border-stone-700 overflow-hidden bg-white dark:bg-stone-900" role="radiogroup" aria-label="Date range">
            {RANGES.map(([key,label]) => (
              <button
                key={key}
                type="button"
                role="radio"
                aria-checked={range === key}
                onClick={() => setRange(key)}
                className={`px-3 py-1.5 text-xs font-semibold whitespace-nowrap ${range === key ? "bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900" : "text-stone-500 dark:text-stone-400 hover:bg-stone-50 dark:hover:bg-stone-800"}`}
              >
                {label}
              </button>
            ))}
          </div>
          <button
            type="button"
            onClick={() => load()}
            disabled={loading}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-stone-200 dark:border-stone-700 text-xs font-semibold text-stone-600 dark:text-stone-300 hover:bg-stone-50 dark:hover:bg-stone-800 disabled:opacity-50"
            title="Refresh now"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? "animate-spin" : ""}`} />
            {data ? `Updated ${ago(data.generatedAt,now)}` : "Refresh"}
          </button>
        </div>
      </div>

      {error && (
        <div className="flex items-center justify-between gap-3 p-4 rounded-xl border border-red-200 bg-red-50 dark:border-red-900/60 dark:bg-red-950/30 text-sm text-red-700 dark:text-red-300" role="alert">
          <span className="flex items-center gap-2"><AlertTriangle className="w-4 h-4" /> {error}</span>
          <button type="button" onClick={() => load()} className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs font-semibold">Try again</button>
        </div>
      )}

      {!data && loading && (
        <div className="space-y-4 animate-pulse" aria-busy="true" aria-label="Loading">
          <div className="grid grid-cols-2 md:grid-cols-3 xl:grid-cols-6 gap-3">
            {Array.from({ length: 6 }).map((_,i) => <div key={i} className="h-24 rounded-2xl bg-stone-200/60 dark:bg-stone-800/60" />)}
          </div>
          <div className="h-72 rounded-2xl bg-stone-200/60 dark:bg-stone-800/60" />
        </div>
      )}

      {data && (
        <div className={`space-y-6 transition-opacity ${loading ? "opacity-60" : ""}`}>
          {noSales && (
            <div className="flex flex-wrap items-center justify-between gap-3 p-4 rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900 text-sm text-stone-600 dark:text-stone-300">
              <span className="flex items-center gap-2">
                <CalendarRange className="w-4 h-4 text-stone-500 dark:text-stone-400" />
                No orders in this period.{data.lastOrderAt ? ` The most recent order came in on ${shortDate(data.lastOrderAt)}.` : " No orders have been placed yet."}
              </span>
              {data.lastOrderAt && range !== "12m" && (
                <button type="button" onClick={() => setRange("12m")} className="px-3 py-1 rounded-lg border border-stone-300 dark:border-stone-700 text-xs font-semibold">
                  Show last 12 months
                </button>
              )}
            </div>
          )}

          {/* KPIs */}
          <KpiGrid>
            <Kpi label="Revenue" value={money(k.revenue.value)} change={k.revenue.change} />
            <Kpi label="Orders" value={num(k.orders.value)} change={k.orders.change} />
            <Kpi label="Avg. order value" value={money(k.averageOrder.value)} change={k.averageOrder.change} />
            <Kpi label="Items sold" value={num(k.itemsSold.value)} change={k.itemsSold.change} />
            <Kpi label="New customers" value={num(k.newCustomers.value)} change={k.newCustomers.change} />
            <Kpi label="Cancelled" value={num(k.cancelled.value)} change={k.cancelled.change} goodWhenUp={false} />
          </KpiGrid>

          {/* Trend + goal */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8">
              <Section
                title="Revenue over time"
                description={`${bucket === "hour" ? "Hourly" : bucket === "week" ? "Weekly" : bucket === "month" ? "Monthly" : "Daily"} sales, excluding cancelled orders. ${num(k.buyers)} customer${k.buyers === 1 ? "" : "s"} bought in this period.`}
              >
                <ChartOrTable
                  chart={<TrendArea data={data.trend} dataKey="revenue" label="Revenue" format={money} granularity={bucket} height={260} />}
                  table={
                    <DataTable
                      columns={[
                        { key: "period",label: bucket === "hour" ? "Hour" : "Period",render: (r) => periodLabel(r.period,bucket),csv: (r) => r.period },
                        { key: "orders",label: "Orders",align: "right",render: (r) => num(r.orders) },
                        { key: "revenue",label: "Revenue",align: "right",render: (r) => money(r.revenue) },
                      ]}
                      rows={data.trend}
                      filename={`revenue-${range}.csv`}
                      pageSize={12}
                    />
                  }
                />
              </Section>
            </div>
            <div className="xl:col-span-4">
              <GoalCard goal={data.goal} onSaved={(goal) => {
                setData((prev) => ({ ...prev,goal }));
                window.dispatchEvent(new Event("store:goal-updated"));
              }} />
            </div>
          </div>

          {/* Needs attention */}
          <Section title="Needs attention" description="Work waiting right now, across all dates. Each tile opens the matching list.">
            <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3">
              <Task icon={Clock} count={a.toConfirm.orders} label="To confirm" detail={`Pending · ${money(a.toConfirm.value)}`} to="/admin/orders?status=PENDING" />
              <Task icon={PackageCheck} count={a.toPack.orders} label="Paid, to pack" detail={`Paid · ${money(a.toPack.value)}`} to="/admin/orders?status=PAID" />
              <Task icon={Package} count={a.toShip.orders} label="To ship" detail={`Processing · ${money(a.toShip.value)}`} to="/admin/orders?status=PROCESSING" />
              <Task icon={Truck} count={a.inTransit.orders} label="In transit" detail={`Shipped · ${money(a.inTransit.value)}`} to="/admin/orders?status=SHIPPED" tone="info" />
              <Task icon={AlertTriangle} count={a.overdue} label="Overdue" detail={`Not shipped after ${a.overdueDays} days`} to="/admin/reports?report=operations" tone="bad" />
              <Task icon={CreditCard} count={a.failedRefunds} label="Failed refunds" detail="Online refunds that didn't go through" to="/admin/orders?paymentStatus=REFUND_FAILED" tone="bad" />
              <Task icon={Banknote} count={a.codToCollect.orders} label="Cash to collect" detail={`COD in transit · ${money(a.codToCollect.value)}`} to="/admin/orders?status=SHIPPED&paymentMethod=COD" />
              <Task icon={Undo2} count={a.returns} label="Returns" detail="To answer or refund" to="/admin/returns" />
              <Task
                icon={a.outOfStock ? PackageX : Boxes}
                count={a.outOfStock + a.lowStock}
                label="Stock alerts"
                detail={`${a.outOfStock} out of stock, ${a.lowStock} at ${a.lowStockLevel} or fewer`}
                to="/admin/reports?report=inventory"
                tone={a.outOfStock ? "bad" : "warn"}
              />
            </div>
          </Section>

          {/* Breakdowns */}
          <div className="grid grid-cols-1 md:grid-cols-2 2xl:grid-cols-3 gap-6">
            <Section title="Orders by status" description="Orders placed in this period, by where they are now.">
              <BarList
                rows={data.statusBreakdown.filter((r) => r.orders > 0)}
                label={(r) => formatStatus(r.status)}
                value={(r) => r.orders}
                secondary={(r) => money(r.value)}
                empty="No orders in this period."
              />
            </Section>
            <Section title="Payment methods" description="Sales in this period by how customers paid.">
              <BarList
                rows={data.paymentMethods}
                label={(r) => PAYMENT_LABELS[r.method] ?? formatStatus(r.method)}
                value={(r) => r.revenue}
                format={money}
                secondary={(r) => `${num(r.orders)} order${r.orders === 1 ? "" : "s"}`}
                empty="No sales in this period."
              />
            </Section>
            <Section title="Top categories" description="Item sales before discounts and shipping.">
              <BarList
                rows={data.topCategories}
                label={(r) => r.name}
                value={(r) => r.revenue}
                format={money}
                secondary={(r) => `${num(r.qty)} sold`}
                empty="No sales in this period."
              />
            </Section>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
            <Section
              title="Best sellers"
              description="Top 5 products by item sales in this period."
              actions={<Link to="/admin/reports?report=products" className="text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline">Product report →</Link>}
            >
              <BarList
                rows={data.topProducts}
                label={(r) => r.title}
                value={(r) => r.revenue}
                format={money}
                secondary={(r) => `${num(r.qty)} sold`}
                empty="No sales in this period."
              />
            </Section>
            <Section
              title="Low and out of stock"
              description={`Enabled variants with ${a.lowStockLevel} or fewer left, lowest first.`}
              actions={<Link to="/admin/products" className="text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline">Manage inventory →</Link>}
            >
              {data.stockAlerts.length ? (
                <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                  {data.stockAlerts.map((v) => (
                    <li key={v.variantId} className="flex items-center justify-between gap-3 py-2 text-xs">
                      <span className="min-w-0">
                        <span className="block truncate font-medium text-stone-800 dark:text-stone-200">{v.title}</span>
                        <span className="font-mono text-xs text-stone-500 dark:text-stone-400">{v.sku}</span>
                      </span>
                      <span className="flex items-center gap-3 shrink-0">
                        <span className="tabular-nums font-semibold text-stone-900 dark:text-stone-100">{num(v.qty)} left</span>
                        <StockState state={v.qty <= 0 ? "OUT" : "LOW"} />
                      </span>
                    </li>
                  ))}
                </ul>
              ) : (
                <Empty>Every enabled variant has more than {a.lowStockLevel} in stock.</Empty>
              )}
            </Section>
          </div>

          {/* Recent activity */}
          <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
            <div className="xl:col-span-8">
              <Section
                title="Latest orders"
                description="The 8 most recent orders, any date. Click one to open it."
                actions={<Link to="/admin/orders" className="text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline">All orders →</Link>}
              >
                {data.recentOrders.length ? (
                  <div className="overflow-x-auto">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="text-left text-xs font-semibold text-stone-500 dark:text-stone-400 border-b border-stone-100 dark:border-stone-800">
                          <th className="py-2 pr-3 font-semibold">Order</th>
                          <th className="py-2 pr-3 font-semibold">Customer</th>
                          <th className="py-2 pr-3 font-semibold">Placed</th>
                          <th className="py-2 pr-3 font-semibold">Payment</th>
                          <th className="py-2 pr-3 font-semibold text-right">Total</th>
                          <th className="py-2 font-semibold">Status</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-stone-100 dark:divide-stone-800">
                        {data.recentOrders.map((o) => (
                          <tr key={o.id} className="hover:bg-stone-50 dark:hover:bg-stone-800/40">
                            <td className="py-2.5 pr-3">
                              <Link to={`/admin/orders?order=${o.id}`} className="font-mono font-semibold text-gold-700 dark:text-gold-400 hover:underline">
                                {o.orderNumber ?? `#${o.id}`}
                              </Link>
                              <span className="block text-xs text-stone-500 dark:text-stone-400">{o.items} item{o.items === 1 ? "" : "s"}</span>
                            </td>
                            <td className="py-2.5 pr-3 text-stone-700 dark:text-stone-200">
                              {o.fullName}
                              <span className="block text-xs text-stone-500 dark:text-stone-400">{o.city}</span>
                            </td>
                            <td className="py-2.5 pr-3 text-stone-500 dark:text-stone-400 whitespace-nowrap">{dateTime(o.createdAt)}</td>
                            <td className="py-2.5 pr-3 text-stone-500 dark:text-stone-400">
                              {PAYMENT_LABELS[o.paymentMethod] ?? "-"}
                              {o.paymentStatus && <span className="block text-xs">{formatStatus(o.paymentStatus)}</span>}
                            </td>
                            <td className="py-2.5 pr-3 text-right font-semibold tabular-nums text-stone-900 dark:text-stone-100">{money(o.grandTotal)}</td>
                            <td className="py-2.5"><StatusBadge status={o.status} /></td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>No orders yet.</Empty>
                )}
              </Section>
            </div>
            <div className="xl:col-span-4">
              <Section
                title="Newest customers"
                description={`${num(data.totals.customers)} customers in total.`}
                actions={<Link to="/admin/customers" className="text-xs font-semibold text-gold-700 dark:text-gold-400 hover:underline capitalize">All customers →</Link>}
              >
                {data.recentCustomers.length ? (
                  <ul className="divide-y divide-stone-100 dark:divide-stone-800">
                    {data.recentCustomers.map((c) => (
                      <li key={c.id}>
                        <Link to={`/admin/customers?customer=${c.id}`} className="flex items-center gap-3 py-2 group">
                          <Avatar photo={c.photo} />
                          <span className="min-w-0 flex-1">
                            <span className="block text-xs font-semibold text-stone-800 dark:text-stone-200 truncate group-hover:underline capitalize">
                              {[c.firstName,c.lastName].filter(Boolean).join(" ")}
                              {!c.isEnabled && <span className="ml-1.5 text-xs font-semibold text-red-600">Blocked</span>}
                            </span>
                            <span className="block text-xs text-stone-500 dark:text-stone-400 truncate">{c.email}</span>
                          </span>
                          <span className="text-right text-xs text-stone-500 dark:text-stone-400 shrink-0">
                            <span className="block">{shortDate(c.createdAt)}</span>
                            <span className="block">{num(c.orders)} order{c.orders === 1 ? "" : "s"}</span>
                          </span>
                        </Link>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <Empty>No customers yet.</Empty>
                )}
              </Section>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
