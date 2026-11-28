import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  BarChart, Bar, XAxis, YAxis, Tooltip, Legend, CartesianGrid,
  PieChart, Pie, Cell, ResponsiveContainer,
} from 'recharts';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';

const ksh = (n) => `Ksh ${Number(n).toLocaleString()}`;
const COLORS = ['#16a34a', '#8b5cf6', '#f59e0b', '#06b6d4', '#ef4444', '#94a3b8'];

const METHOD_STYLE = {
  CASH: { label: 'Cash', color: '#f59e0b', bg: 'bg-amber-50', text: 'text-amber-700' },
  MPESA: { label: 'M-Pesa', color: '#16a34a', bg: 'bg-green-50', text: 'text-green-700' },
  OTHER: { label: 'Other', color: '#94a3b8', bg: 'bg-gray-100', text: 'text-gray-600' },
};
const PAY_LABEL = { MPESA: 'M-Pesa', CASH: 'Cash', OTHER: 'Other' };

const PRESETS = [
  { value: '1', label: 'Today' },
  { value: '7', label: 'Last 7 days' },
  { value: '30', label: 'Last 30 days' },
  { value: '90', label: 'Last 90 days' },
  { value: 'custom', label: 'Custom range' },
];

function toDateInput(d) {
  const pad = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

const fmtDate = (str, withYear = false) =>
  new Date(`${str}T00:00:00`).toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : { weekday: 'short' }),
  });

function Change({ value }) {
  if (value === null || value === undefined) return null;
  const up = value >= 0;
  return (
    <div className={`mt-1 text-xs ${up ? 'text-green-600' : 'text-red-500'}`}>
      {up ? '▲' : '▼'} {Math.abs(value)}% vs previous period
    </div>
  );
}

function StatCard({ label, value, children }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="text-sm text-gray-500">{label}</div>
      <div className="mt-1 text-2xl font-bold">{value}</div>
      {children}
    </div>
  );
}

function Card({ title, action, children, className = '' }) {
  return (
    <div className={`rounded-xl bg-white p-4 shadow-sm ${className}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <h3 className="font-semibold">{title}</h3>
        {action}
      </div>
      {children}
    </div>
  );
}

export default function Manager() {
  const { user } = useAuth();
  const [range, setRange] = useState('30');
  const [from, setFrom] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 6);
    return toDateInput(d);
  });
  const [to, setTo] = useState(() => toDateInput(new Date()));
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let query;
    if (range === 'custom') {
      if (!from || !to) return;
      query = `from=${from}&to=${to}`;
    } else {
      query = `days=${range}`;
    }

    let cancelled = false;
    setError('');
    apiFetch(`/api/reports?${query}`)
      .then((d) => {
        if (!cancelled) setData(d);
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [range, from, to]);

  // Days that had sales, newest first, with their totals
  const dailyRows = useMemo(
    () => (data ? data.daily.filter((d) => d.orders > 0).reverse() : []),
    [data]
  );
  const dailyTotals = useMemo(
    () =>
      dailyRows.reduce(
        (t, d) => ({
          orders: t.orders + d.orders,
          cash: t.cash + d.cash,
          mpesa: t.mpesa + d.mpesa,
          other: t.other + d.other,
          total: t.total + d.total,
        }),
        { orders: 0, cash: 0, mpesa: 0, other: 0, total: 0 }
      ),
    [dailyRows]
  );

  const maxItem = data?.topItems[0]?.revenue || 1;
  const catTotal = data ? data.byCategory.reduce((s, c) => s + c.value, 0) : 0;
  const share = (amount) =>
    data && data.revenue > 0 ? Math.round((amount / data.revenue) * 100) : 0;

  function downloadCsv() {
    const rows = [['Date', 'Orders', 'Cash', 'M-Pesa', 'Other', 'Total']];
    for (const d of data.daily) {
      rows.push([d.date, d.orders, d.cash, d.mpesa, d.other, d.total]);
    }
    const sum = (key) => data.daily.reduce((s, d) => s + d[key], 0);
    rows.push(['TOTAL', sum('orders'), sum('cash'), sum('mpesa'), sum('other'), sum('total')]);

    const csv = rows.map((r) => r.join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `sales-${data.range.from}-to-${data.range.to}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  const dateInput =
    'rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:border-green-600';

  return (
    <div className="flex h-screen flex-col bg-gray-50 text-gray-900 md:flex-row">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Manager Dashboard</h1>
            <p className="text-sm text-gray-500">
              {data
                ? `${fmtDate(data.range.from, true)} to ${fmtDate(data.range.to, true)}`
                : 'Business performance, sales trends and inventory overview'}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <select
              value={range}
              onChange={(e) => setRange(e.target.value)}
              className={dateInput}
            >
              {PRESETS.map((p) => (
                <option key={p.value} value={p.value}>
                  {p.label}
                </option>
              ))}
            </select>
            {range === 'custom' && (
              <>
                <input
                  type="date"
                  value={from}
                  max={to}
                  onChange={(e) => setFrom(e.target.value)}
                  className={dateInput}
                />
                <span className="text-sm text-gray-400">to</span>
                <input
                  type="date"
                  value={to}
                  min={from}
                  onChange={(e) => setTo(e.target.value)}
                  className={dateInput}
                />
              </>
            )}
            <div className="text-right text-sm">
              <div className="font-semibold">{user.name}</div>
              <div className="text-xs text-gray-400">Manager</div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>
        )}
        {!data && !error && <p className="mt-6 text-sm text-gray-400">Loading...</p>}

        {data && (
          <>
            {data.refundsNeeded > 0 && (
              <div className="mt-4 rounded-lg border border-red-200 bg-red-50 p-3 text-sm text-red-700">
                {data.refundsNeeded} cancelled order{data.refundsNeeded > 1 ? 's' : ''} received
                an M-Pesa payment and may need a refund. Look for "Cancelled - PAID, refund" on
                the{' '}
                <Link to="/orders" className="font-semibold underline">
                  Orders page
                </Link>
                .
              </div>
            )}

            {/* Stat cards */}
            <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-5">
              <StatCard label="Total Revenue" value={ksh(data.revenue)}>
                <div className="mt-1 text-xs text-gray-400">Includes {ksh(data.tax)} tax</div>
                <Change value={data.revenueChange} />
              </StatCard>
              <StatCard label="Total Orders" value={data.orderCount.toLocaleString()}>
                <Change value={data.orderChange} />
              </StatCard>
              <StatCard label="Average Order Value" value={ksh(data.avgOrder)} />
              <StatCard label="Items Sold" value={data.itemsSold.toLocaleString()} />
              <StatCard
                label="Estimated Profit"
                value={<span className={data.profit < 0 ? 'text-red-600' : ''}>{ksh(data.profit)}</span>}
              >
                <div className="mt-1 text-xs text-gray-500">
                  {data.margin !== null ? `${data.margin}% margin` : 'No sales yet'}
                </div>
                <div className="text-xs text-gray-400">From recipe costs, before tax</div>
              </StatCard>
            </div>

            {/* Payments by method */}
            <Card title="Payments received by method" className="mt-6">
              <div className="flex flex-wrap items-stretch gap-3">
                {data.payments.map((p, i) => (
                  <Fragment key={p.method}>
                    {i > 0 && <span className="self-center text-2xl text-gray-300">+</span>}
                    <div className={`min-w-[150px] flex-1 rounded-xl p-4 ${METHOD_STYLE[p.method].bg}`}>
                      <div className={`text-sm font-medium ${METHOD_STYLE[p.method].text}`}>
                        {METHOD_STYLE[p.method].label}
                      </div>
                      <div className="mt-1 text-xl font-bold">{ksh(p.amount)}</div>
                      <div className="text-xs text-gray-500">
                        {p.count} order{p.count === 1 ? '' : 's'} · {share(p.amount)}%
                      </div>
                    </div>
                  </Fragment>
                ))}
                <span className="self-center text-2xl text-gray-300">=</span>
                <div className="min-w-[170px] flex-1 rounded-xl bg-gray-900 p-4 text-white">
                  <div className="text-sm text-gray-300">Total collected</div>
                  <div className="mt-1 text-xl font-bold">{ksh(data.revenue)}</div>
                  <div className="text-xs text-gray-400">
                    {data.orderCount} order{data.orderCount === 1 ? '' : 's'}, tax included
                  </div>
                </div>
              </div>

              {data.revenue > 0 && (
                <div className="mt-4 flex h-2 overflow-hidden rounded-full bg-gray-100">
                  {data.payments.map((p) => (
                    <div
                      key={p.method}
                      style={{
                        width: `${(p.amount / data.revenue) * 100}%`,
                        background: METHOD_STYLE[p.method].color,
                      }}
                    />
                  ))}
                </div>
              )}

              <p className="mt-3 text-xs text-gray-400">
                Cash is the amount of sales paid in cash (not counting change given back).
                {data.cancelled > 0 &&
                  ` ${data.cancelled} cancelled order${data.cancelled === 1 ? ' is' : 's are'} not counted.`}
              </p>
            </Card>

            {/* Charts */}
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              <Card title="Sales Performance" className="xl:col-span-2">
                <div className="h-64">
                  <ResponsiveContainer width="100%" height="100%">
                    <BarChart data={data.daily}>
                      <CartesianGrid strokeDasharray="3 3" vertical={false} />
                      <XAxis dataKey="label" tick={{ fontSize: 11 }} interval="preserveStartEnd" />
                      <YAxis tick={{ fontSize: 11 }} width={50} />
                      <Tooltip formatter={(v) => ksh(v)} />
                      <Legend />
                      <Bar dataKey="cash" name="Cash" stackId="s" fill={METHOD_STYLE.CASH.color} />
                      <Bar dataKey="mpesa" name="M-Pesa" stackId="s" fill={METHOD_STYLE.MPESA.color} />
                      <Bar dataKey="other" name="Other" stackId="s" fill={METHOD_STYLE.OTHER.color} />
                    </BarChart>
                  </ResponsiveContainer>
                </div>
              </Card>

              <Card title="Sales by Category">
                {data.byCategory.length === 0 ? (
                  <p className="text-sm text-gray-400">No sales in this period.</p>
                ) : (
                  <div className="flex items-center gap-2">
                    <div className="h-44 w-44 shrink-0">
                      <ResponsiveContainer width="100%" height="100%">
                        <PieChart>
                          <Pie data={data.byCategory} dataKey="value" innerRadius={45} outerRadius={75}>
                            {data.byCategory.map((_, i) => (
                              <Cell key={i} fill={COLORS[i % COLORS.length]} />
                            ))}
                          </Pie>
                          <Tooltip formatter={(v) => ksh(v)} />
                        </PieChart>
                      </ResponsiveContainer>
                    </div>
                    <ul className="flex-1 space-y-1.5 text-sm">
                      {data.byCategory.map((c, i) => (
                        <li key={c.name} className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <span
                              className="h-2.5 w-2.5 rounded-full"
                              style={{ background: COLORS[i % COLORS.length] }}
                            />
                            {c.name}
                          </span>
                          <span className="text-gray-500">
                            {Math.round((c.value / catTotal) * 100)}%
                          </span>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
              </Card>
            </div>

            {/* Daily sales and top items */}
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              <Card
                title="Daily Sales"
                className="xl:col-span-2"
                action={
                  <button
                    onClick={downloadCsv}
                    className="rounded-lg border border-green-600 px-3 py-1.5 text-xs font-semibold text-green-700 hover:bg-green-50"
                  >
                    Download CSV
                  </button>
                }
              >
                <div className="max-h-72 overflow-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="sticky top-0 bg-white text-xs text-gray-400">
                      <tr>
                        <th className="py-2 pr-3">Date</th>
                        <th className="pr-3">Orders</th>
                        <th className="pr-3">Cash</th>
                        <th className="pr-3">M-Pesa</th>
                        <th className="pr-3">Other</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {dailyRows.map((d) => (
                        <tr key={d.date} className="border-t border-gray-100">
                          <td className="whitespace-nowrap py-2 pr-3">{fmtDate(d.date)}</td>
                          <td className="pr-3 text-gray-500">{d.orders}</td>
                          <td className="pr-3">{ksh(d.cash)}</td>
                          <td className="pr-3">{ksh(d.mpesa)}</td>
                          <td className="pr-3">{ksh(d.other)}</td>
                          <td className="font-medium">{ksh(d.total)}</td>
                        </tr>
                      ))}
                      {dailyRows.length === 0 && (
                        <tr>
                          <td colSpan="6" className="py-4 text-gray-400">
                            No sales in this period.
                          </td>
                        </tr>
                      )}
                    </tbody>
                    {dailyRows.length > 0 && (
                      <tfoot>
                        <tr className="border-t-2 border-gray-200 font-bold">
                          <td className="py-2 pr-3">Total</td>
                          <td className="pr-3">{dailyTotals.orders}</td>
                          <td className="pr-3">{ksh(dailyTotals.cash)}</td>
                          <td className="pr-3">{ksh(dailyTotals.mpesa)}</td>
                          <td className="pr-3">{ksh(dailyTotals.other)}</td>
                          <td>{ksh(dailyTotals.total)}</td>
                        </tr>
                      </tfoot>
                    )}
                  </table>
                </div>
              </Card>

              <Card title="Top Selling Items">
                {data.topItems.length === 0 && (
                  <p className="text-sm text-gray-400">No sales in this period.</p>
                )}
                <div className="space-y-4">
                  {data.topItems.map((t) => (
                    <div key={t.name}>
                      <div className="flex justify-between text-sm">
                        <span className="font-medium">{t.name}</span>
                        <span className="text-gray-500">{ksh(t.revenue)}</span>
                      </div>
                      <div className="mt-1 h-2 rounded-full bg-gray-100">
                        <div
                          className="h-2 rounded-full bg-green-600"
                          style={{ width: `${(t.revenue / maxItem) * 100}%` }}
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </Card>
            </div>

            {/* Cashiers and inventory */}
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              <Card title="Sales by Cashier" className="xl:col-span-2">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead className="text-xs text-gray-400">
                      <tr>
                        <th className="py-2 pr-3">Cashier</th>
                        <th className="pr-3">Orders</th>
                        <th className="pr-3">Cash</th>
                        <th className="pr-3">M-Pesa</th>
                        <th className="pr-3">Other</th>
                        <th>Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {data.byCashier.map((c) => (
                        <tr key={c.name} className="border-t border-gray-100">
                          <td className="py-2 pr-3 font-medium">{c.name}</td>
                          <td className="pr-3 text-gray-500">{c.orders}</td>
                          <td className="pr-3">{ksh(c.cash)}</td>
                          <td className="pr-3">{ksh(c.mpesa)}</td>
                          <td className="pr-3">{ksh(c.other)}</td>
                          <td className="font-medium">{ksh(c.total)}</td>
                        </tr>
                      ))}
                      {data.byCashier.length === 0 && (
                        <tr>
                          <td colSpan="6" className="py-4 text-gray-400">
                            No sales in this period.
                          </td>
                        </tr>
                      )}
                    </tbody>
                  </table>
                </div>
              </Card>

              <Card title="Inventory Overview">
                <div className="grid grid-cols-3 gap-2 text-center">
                  <div className="rounded-lg bg-green-50 p-3">
                    <div className="text-xl font-bold text-green-700">{data.inventory.inStock}</div>
                    <div className="text-xs text-gray-500">In Stock</div>
                  </div>
                  <div className="rounded-lg bg-orange-50 p-3">
                    <div className="text-xl font-bold text-orange-600">{data.inventory.low}</div>
                    <div className="text-xs text-gray-500">Low Stock</div>
                  </div>
                  <div className="rounded-lg bg-red-50 p-3">
                    <div className="text-xl font-bold text-red-600">{data.inventory.out}</div>
                    <div className="text-xs text-gray-500">Out of Stock</div>
                  </div>
                </div>
              </Card>
            </div>

            {/* Recent orders and insights */}
            <div className="mt-4 grid gap-4 xl:grid-cols-3">
              <Card title="Recent Orders" className="xl:col-span-2">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-gray-400">
                    <tr>
                      <th className="pb-2">Order</th>
                      <th>Time</th>
                      <th>Payment</th>
                      <th>Total</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.recent.map((o) => (
                      <tr key={o.id} className="border-t border-gray-100">
                        <td className="py-2">#{o.id}</td>
                        <td className="text-gray-500">
                          {new Date(o.createdAt).toLocaleString([], {
                            dateStyle: 'medium',
                            timeStyle: 'short',
                          })}
                        </td>
                        <td>{PAY_LABEL[o.payMethod] || o.payMethod}</td>
                        <td>{ksh(o.total)}</td>
                      </tr>
                    ))}
                    {data.recent.length === 0 && (
                      <tr>
                        <td colSpan="4" className="py-3 text-gray-400">
                          No orders yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </Card>

              <Card title="Business Insights">
                <ul className="space-y-3 text-sm">
                  {data.insights.map((text, i) => (
                    <li key={i} className="flex gap-2">
                      <span className="mt-1.5 h-2 w-2 shrink-0 rounded-full bg-green-600" />
                      <span>{text}</span>
                    </li>
                  ))}
                </ul>
              </Card>
            </div>
          </>
        )}
      </main>
    </div>
  );
}