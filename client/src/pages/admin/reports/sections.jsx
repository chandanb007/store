import {
    Section,
    Kpi,
    KpiGrid,
    DataTable,
    ChartOrTable,
    TrendArea,
    TrendBars,
    BarList,
    StockState,
    Empty,
    money,
    num,
    pct,
    dateTime,
    dateLabel,
    periodLabel,
    hoursLabel,
} from "./ui.jsx";
import { StatusBadge,formatStatus } from "../order/Update.jsx";

const fileName = (report,part,range) => `${report}-${part}-${range.from}-to-${range.to}.csv`;

const trendTable = (rows,range,columns,report) => (
    <DataTable
        rows={rows}
        filename={fileName(report,"trend",range)}
        columns={[
            { key: "period",label: range.granularity,render: (r) => periodLabel(r.period,range.granularity),sortValue: (r) => r.period },
            ...columns,
        ]}
        initialSort={{ key: "period",dir: "desc" }}
    />
);

/* ------------------------------------------------------------------ Sales */

export const SalesReport = ({ data }) => {
    const { kpis,range } = data;
    const hasOrders = kpis.orders.value + kpis.cancelled.value > 0;
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="Revenue" value={money(kpis.revenue.value)} change={kpis.revenue.change} />
                <Kpi label="Orders" value={num(kpis.orders.value)} change={kpis.orders.change} />
                <Kpi label="Average order" value={money(kpis.averageOrder.value)} change={kpis.averageOrder.change} />
                <Kpi label="Items sold" value={num(kpis.itemsSold.value)} change={kpis.itemsSold.change} />
                <Kpi label="Discounts given" value={money(kpis.discount.value)} change={kpis.discount.change} goodWhenUp={false} />
                <Kpi
                    label="Cancellation rate"
                    value={pct(kpis.cancellationRate.value)}
                    hint={`${num(kpis.cancelled.value)} orders, ${money(kpis.cancelledValue.value)} • was ${pct(kpis.cancellationRate.previous)}`}
                />
            </KpiGrid>

            <Section title="Revenue over time" description="Order totals (after discounts, including shipping), excluding cancelled orders.">
                {!hasOrders ? <Empty /> : (
                    <ChartOrTable
                        chart={<TrendArea data={data.trend} dataKey="revenue" label="Revenue" format={money} granularity={range.granularity} />}
                        table={trendTable(data.trend,range,[
                            { key: "revenue",label: "Revenue",align: "right",render: (r) => money(r.revenue) },
                            { key: "orders",label: "Orders",align: "right" },
                            { key: "itemsSold",label: "Items sold",align: "right" },
                            { key: "cancelled",label: "Cancelled",align: "right" },
                        ],"sales")}
                    />
                )}
            </Section>

            <Section title="Orders over time" description="A separate chart from revenue: two different scales never share one axis.">
                {!hasOrders ? <Empty /> : (
                    <TrendBars data={data.trend} series={[{ key: "orders",label: "Orders" }]} granularity={range.granularity} />
                )}
            </Section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <Section title="Orders by status" description="Every order placed in the period, by where it is now.">
                    <BarList
                        rows={data.byStatus}
                        label={(r) => formatStatus(r.status)}
                        value={(r) => r.orders}
                        secondary={(r) => money(r.value)}
                    />
                </Section>
                <Section title="Payment methods" description="Revenue by how customers chose to pay.">
                    <BarList
                        rows={data.byPaymentMethod}
                        label={(r) => (r.method === "COD" ? "Cash on delivery" : formatStatus(r.method))}
                        value={(r) => r.revenue}
                        format={money}
                        secondary={(r) => `${num(r.orders)} orders`}
                    />
                </Section>
                <Section title="Money collected" description="Revenue in the period by payment state. Awaiting is mostly cash on delivery not yet delivered.">
                    <BarList
                        rows={[
                            { label: "Received",value: data.collection.received },
                            { label: "Awaiting payment",value: data.collection.awaiting },
                            { label: "Failed",value: data.collection.failed },
                            { label: "Refunded",value: data.collection.refunded },
                        ]}
                        label={(r) => r.label}
                        value={(r) => r.value}
                        format={money}
                    />
                </Section>
            </div>
        </div>
    );
};

/* -------------------------------------------------------------- Products */

export const ProductReport = ({ data }) => {
    const { range } = data;
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="Item sales" value={money(data.summary.revenue)} hint="Before order discounts and shipping" />
                <Kpi label="Units sold" value={num(data.summary.units)} />
                <Kpi label="Products sold" value={num(data.summary.productsSold)} hint="Distinct variants" />
                <Kpi label="No sales" value={num(data.summary.noSales)} hint="Sellable variants with no orders" />
            </KpiGrid>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2">
                    <Section title="Best sellers" description="Variants ranked by item sales in the period. Change compares units with the previous period.">
                        <DataTable
                            rows={data.topProducts}
                            filename={fileName("products","best-sellers",range)}
                            initialSort={{ key: "revenue",dir: "desc" }}
                            empty="No products sold in this period."
                            columns={[
                                { key: "productTitle",label: "Product",render: (r) => <span className="font-medium capitalize">{r.productTitle}</span> },
                                { key: "sku",label: "SKU" },
                                { key: "category",label: "Category" },
                                { key: "units",label: "Units",align: "right" },
                                { key: "orders",label: "Orders",align: "right" },
                                { key: "revenue",label: "Sales",align: "right",render: (r) => money(r.revenue) },
                                { key: "share",label: "Share",align: "right",render: (r) => pct(r.share) },
                                {
                                    key: "unitsChange",
                                    label: "Units vs prev.",
                                    align: "right",
                                    render: (r) => (r.unitsChange === null ? "new" : `${r.unitsChange > 0 ? "+" : ""}${r.unitsChange}%`),
                                },
                                { key: "stock",label: "Stock left",align: "right",render: (r) => num(r.stock) },
                            ]}
                        />
                    </Section>
                </div>
                <Section title="Sales by category" description="Item sales per category.">
                    <BarList
                        rows={data.categories}
                        label={(r) => r.category}
                        value={(r) => r.revenue}
                        format={money}
                        secondary={(r) => pct(r.share)}
                        empty="No sales in this period."
                    />
                </Section>
            </div>

            <Section title="Wanted but not bought" description="What is sitting in wishlists and carts right now: demand to follow up on, or to restock.">
                <DataTable
                    rows={data.demand}
                    filename={fileName("products","demand",range)}
                    initialSort={{ key: "wishlisted",dir: "desc" }}
                    empty="No products in wishlists or carts."
                    columns={[
                        { key: "productTitle",label: "Product" },
                        { key: "sku",label: "SKU" },
                        { key: "wishlisted",label: "Wishlists",align: "right" },
                        { key: "inCarts",label: "Carts",align: "right" },
                        { key: "cartUnits",label: "Units in carts",align: "right" },
                        { key: "stock",label: "Stock",align: "right" },
                    ]}
                />
            </Section>

            <Section title="No sales in this period" description="Enabled variants listed before the period that sold nothing, with the stock tied up in them.">
                <DataTable
                    rows={data.noSales}
                    filename={fileName("products","no-sales",range)}
                    initialSort={{ key: "stockValue",dir: "desc" }}
                    empty="Every sellable variant sold at least once."
                    columns={[
                        { key: "productTitle",label: "Product" },
                        { key: "sku",label: "SKU" },
                        { key: "category",label: "Category" },
                        { key: "stock",label: "Stock",align: "right" },
                        { key: "price",label: "Price",align: "right",render: (r) => money(r.price) },
                        { key: "stockValue",label: "Stock value",align: "right",render: (r) => money(r.stockValue) },
                    ]}
                />
            </Section>
        </div>
    );
};

/* ------------------------------------------------------------- Inventory */

export const InventoryReport = ({ data,lowStock,onLowStockChange }) => {
    const { range,summary } = data;
    const movementLabel = { SALE: "Sold",RETURN: "Returned",ADJUSTMENT: "Adjusted",PURCHASE: "Purchased" };
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="Stock value" value={money(summary.stockValue)} hint="At current selling prices" />
                <Kpi label="Units in stock" value={num(summary.units)} hint={`${num(summary.variants)} variants`} />
                <Kpi label="Out of stock" value={num(summary.outOfStock)} />
                <Kpi label="Low stock" value={num(summary.lowStock)} hint={`${data.lowStockThreshold} or fewer left`} />
                <Kpi label="Running out" value={num(summary.runningOut)} hint="Under 14 days at the last 30 days' pace" />
                <Kpi label="Stock moves" value={num(data.movementsTotal)} hint="In the period" />
            </KpiGrid>

            <Section
                title="Stock levels"
                description="Lowest stock first. Days of cover = stock ÷ average daily sales in the 30 days to the end of the period. The date range doesn't change stock levels: they're always current."
                actions={
                    <label className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400 capitalize">
                        Low stock at
                        <input
                            type="number"
                            min="0"
                            value={lowStock}
                            onChange={(e) => onLowStockChange(e.target.value)}
                            className="w-16 h-7 px-2 rounded-md border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-950 text-xs"
                        />
                        or fewer
                    </label>
                }
            >
                <DataTable
                    rows={data.stock}
                    filename={fileName("inventory","stock",range)}
                    initialSort={{ key: "stock",dir: "asc" }}
                    empty="No products yet."
                    columns={[
                        { key: "state",label: "State",render: (r) => <StockState state={r.state} />,sortValue: (r) => ({ OUT: 0,LOW: 1,OK: 2 })[r.state] },
                        { key: "productTitle",label: "Product",render: (r) => <span className="font-medium capitalize">{r.productTitle}{!r.sellable && <span className="ml-1.5 text-xs text-stone-500 dark:text-stone-400">(hidden)</span>}</span> },
                        { key: "sku",label: "SKU" },
                        { key: "category",label: "Category" },
                        { key: "stock",label: "Stock",align: "right" },
                        { key: "soldLast30",label: "Sold (30 days)",align: "right" },
                        { key: "daysOfCover",label: "Days of cover",align: "right",render: (r) => (r.daysOfCover === null ? "No recent sales" : num(r.daysOfCover)) },
                        { key: "price",label: "Price",align: "right",render: (r) => money(r.price) },
                        { key: "stockValue",label: "Value",align: "right",render: (r) => money(r.stockValue) },
                    ]}
                />
            </Section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <Section title="Stock movements by type" description="Units in (+) and out (−) during the period.">
                    {data.movementsByType.length === 0 ? <Empty /> : (
                        <ul className="space-y-2 text-sm">
                            {data.movementsByType.map((m) => (
                                <li key={m.type} className="flex items-center justify-between">
                                    <span className="text-stone-700 dark:text-stone-200">{movementLabel[m.type] ?? m.type}</span>
                                    <span className="tabular-nums font-semibold text-stone-900 dark:text-stone-100">
                                        {m.units > 0 ? "+" : ""}{num(m.units)} units
                                        <span className="ml-2 font-normal text-xs text-stone-500 dark:text-stone-400">{num(m.entries)} entries</span>
                                    </span>
                                </li>
                            ))}
                        </ul>
                    )}
                </Section>
                <div className="xl:col-span-2">
                    <Section
                        title="Stock ledger"
                        description={`Every stock change in the period, newest first${data.movementsTotal > data.movements.length ? ` (latest ${data.movements.length} of ${data.movementsTotal})` : ""}.`}
                    >
                        <DataTable
                            rows={data.movements}
                            filename={fileName("inventory","ledger",range)}
                            empty="No stock changes in this period."
                            columns={[
                                { key: "at",label: "When",render: (r) => dateTime(r.at),csv: (r) => r.at },
                                { key: "type",label: "Type",render: (r) => movementLabel[r.type] ?? r.type },
                                { key: "productTitle",label: "Product" },
                                { key: "sku",label: "SKU" },
                                { key: "qty",label: "Units",align: "right",render: (r) => `${r.qty > 0 ? "+" : ""}${r.qty}` },
                                { key: "orderNumber",label: "Order" },
                                { key: "notes",label: "Note" },
                            ]}
                        />
                    </Section>
                </div>
            </div>
        </div>
    );
};

/* -------------------------------------------------------------- Customers */

export const CustomerReport = ({ data }) => {
    const { range,summary } = data;
    const anyBuyers = data.trend.some((t) => t.firstTimeBuyers + t.returningBuyers > 0);
    const anySignups = data.trend.some((t) => t.signups > 0);
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="New sign-ups" value={num(summary.signups.value)} change={summary.signups.change} />
                <Kpi label="Buyers" value={num(summary.buyers)} hint="Placed at least one order" />
                <Kpi label="First-time buyers" value={num(summary.newBuyers)} />
                <Kpi label="Returning buyers" value={num(summary.returningBuyers)} />
                <Kpi label="Revenue per buyer" value={money(summary.revenuePerBuyer)} />
                <Kpi label="Repeat rate" value={pct(summary.repeatRate)} hint={`All time • avg lifetime ${money(summary.averageLifetimeValue)}`} />
            </KpiGrid>

            <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <Section title="Buyers over time" description="Each buyer counts once per period: first-time in the period of their first ever order, returning after that.">
                    {!anyBuyers ? <Empty /> : (
                        <ChartOrTable
                            chart={
                                <TrendBars
                                    data={data.trend}
                                    granularity={range.granularity}
                                    series={[
                                        { key: "firstTimeBuyers",label: "First-time" },
                                        { key: "returningBuyers",label: "Returning" },
                                    ]}
                                />
                            }
                            table={trendTable(data.trend,range,[
                                { key: "firstTimeBuyers",label: "First-time",align: "right" },
                                { key: "returningBuyers",label: "Returning",align: "right" },
                                { key: "signups",label: "Sign-ups",align: "right" },
                            ],"customers")}
                        />
                    )}
                </Section>
                <Section title="Sign-ups over time" description="New customer accounts.">
                    {!anySignups ? <Empty>No new sign-ups in this period.</Empty> : (
                        <TrendBars data={data.trend} granularity={range.granularity} series={[{ key: "signups",label: "Sign-ups" }]} />
                    )}
                </Section>
            </div>

            <Section title="Top customers" description="By spend in the period, with their all-time totals.">
                <DataTable
                    rows={data.topCustomers}
                    filename={fileName("customers","top",range)}
                    initialSort={{ key: "spent",dir: "desc" }}
                    empty="No orders in this period."
                    columns={[
                        { key: "name",label: "Customer",render: (r) => <span className="font-medium">{r.name}{(r.role === "ADMIN" || r.role === "STAFF") && <span className="ml-1.5 text-xs text-stone-500 dark:text-stone-400">({r.role === "ADMIN" ? "owner" : "staff"})</span>}</span> },
                        { key: "email",label: "Email" },
                        { key: "orders",label: "Orders",align: "right" },
                        { key: "spent",label: "Spent",align: "right",render: (r) => money(r.spent) },
                        { key: "lifetimeOrders",label: "All-time orders",align: "right" },
                        { key: "lifetimeSpent",label: "All-time spent",align: "right",render: (r) => money(r.lifetimeSpent) },
                        { key: "firstOrderAt",label: "Customer since",render: (r) => dateLabel(r.firstOrderAt?.slice(0,10),"day"),csv: (r) => r.firstOrderAt },
                        { key: "lastOrderAt",label: "Last order",render: (r) => dateTime(r.lastOrderAt),csv: (r) => r.lastOrderAt },
                    ]}
                />
            </Section>
        </div>
    );
};

/* ---------------------------------------------------------------- Coupons */

export const CouponReport = ({ data }) => {
    const { range,summary } = data;
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="Orders with a coupon" value={num(summary.ordersWithCoupon)} hint={`${pct(summary.couponShare)} of orders`} />
                <Kpi label="Discount given" value={money(summary.discount)} />
                <Kpi label="Revenue from them" value={money(summary.revenue)} />
                <Kpi label="Avg order, with coupon" value={money(summary.averageOrderWithCoupon)} />
                <Kpi label="Avg order, without" value={money(summary.averageOrderWithout)} />
            </KpiGrid>

            <Section title="Coupon performance" description="Revenue per ₹1 of discount: how much each coupon brought in for what it cost.">
                <DataTable
                    rows={data.coupons}
                    filename={fileName("coupons","performance",range)}
                    initialSort={{ key: "uses",dir: "desc" }}
                    empty="No coupons used in this period."
                    columns={[
                        { key: "code",label: "Code",render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
                        { key: "name",label: "Name" },
                        { key: "discountValue",label: "Offer",render: (r) => (r.discountType === "PERCENTAGE" ? `${r.discountValue}%` : money(r.discountValue)) },
                        { key: "state",label: "Now" },
                        { key: "uses",label: "Uses",align: "right" },
                        { key: "customers",label: "Customers",align: "right" },
                        { key: "discount",label: "Discount",align: "right",render: (r) => money(r.discount) },
                        { key: "revenue",label: "Revenue",align: "right",render: (r) => money(r.revenue) },
                        { key: "returnOnDiscount",label: "₹ per ₹1 off",align: "right",render: (r) => (r.returnOnDiscount === null ? "-" : `₹${r.returnOnDiscount}`) },
                    ]}
                />
            </Section>

            <Section title="Coupons not used in this period">
                <DataTable
                    rows={data.unused}
                    filename={fileName("coupons","unused",range)}
                    empty="Every coupon was used."
                    columns={[
                        { key: "code",label: "Code",render: (r) => <span className="font-mono font-semibold">{r.code}</span> },
                        { key: "name",label: "Name" },
                        { key: "discountValue",label: "Offer",render: (r) => (r.discountType === "PERCENTAGE" ? `${r.discountValue}%` : money(r.discountValue)) },
                        { key: "state",label: "Now" },
                        { key: "endDate",label: "Ends",render: (r) => dateTime(r.endDate),csv: (r) => r.endDate },
                    ]}
                />
            </Section>
        </div>
    );
};

/* ------------------------------------------------------------- Operations */

export const OperationsReport = ({ data,onOpenOrder }) => {
    const { range,summary } = data;
    return (
        <div className="space-y-4">
            <KpiGrid>
                <Kpi label="Open orders" value={num(summary.openOrders)} hint={`${money(summary.openValue)} not yet delivered`} />
                <Kpi label="Overdue" value={num(summary.overdue)} hint="Not shipped, older than 3 days" />
                <Kpi label="Delivered" value={num(summary.deliveredInRange)} hint="In the period" />
                <Kpi label="Avg time to deliver" value={hoursLabel(summary.averageDeliveryHours)} hint={`Median ${hoursLabel(summary.medianDeliveryHours)}`} />
                <Kpi label="Cancellation rate" value={pct(summary.cancellationRate)} hint="Orders placed in the period" />
            </KpiGrid>

            <Section title="Order backlog" description="Open orders right now, by status and how long ago they were placed. Not affected by the date range.">
                <DataTable
                    rows={data.backlog}
                    filename={fileName("operations","backlog",range)}
                    columns={[
                        { key: "status",label: "Status",render: (r) => <StatusBadge status={r.status} /> },
                        { key: "orders",label: "Orders",align: "right" },
                        ...data.ageBuckets.map((bucket) => ({ key: bucket,label: bucket,align: "right" })),
                        { key: "value",label: "Value",align: "right",render: (r) => money(r.value) },
                    ]}
                />
            </Section>

            <div className="grid grid-cols-1 xl:grid-cols-3 gap-4">
                <div className="xl:col-span-2">
                    <Section title="Oldest unshipped orders" description="Click an order to open it.">
                        <DataTable
                            rows={data.oldestOpen}
                            filename={fileName("operations","oldest-open",range)}
                            initialSort={{ key: "ageDays",dir: "desc" }}
                            empty="Nothing waiting to ship."
                            onRowClick={(r) => onOpenOrder(r.id)}
                            columns={[
                                { key: "orderNumber",label: "Order",render: (r) => <span className="font-semibold text-gold-700">{r.orderNumber}</span> },
                                { key: "fullName",label: "Customer" },
                                { key: "city",label: "City" },
                                { key: "status",label: "Status",render: (r) => <StatusBadge status={r.status} /> },
                                { key: "ageDays",label: "Days waiting",align: "right" },
                                { key: "grandTotal",label: "Total",align: "right",render: (r) => money(r.grandTotal) },
                            ]}
                        />
                    </Section>
                </div>
                <Section title="Top delivery locations" description="Revenue by city, orders placed in the period.">
                    <BarList
                        rows={data.topLocations}
                        label={(r) => r.location}
                        value={(r) => r.revenue}
                        format={money}
                        secondary={(r) => `${num(r.orders)} orders`}
                        empty="No orders in this period."
                    />
                </Section>
            </div>
        </div>
    );
};
