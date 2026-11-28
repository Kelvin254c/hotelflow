import { useEffect, useMemo, useState } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';

const PAGE_SIZE = 10;

const ksh = (n) => `Ksh ${Number(n).toLocaleString()}`;
const qty = (n) =>
  Number(Math.round(n * 1000) / 1000).toLocaleString(undefined, { maximumFractionDigits: 3 });
const plain = (n) => Math.round(n * 1000) / 1000;

const STATUS = {
  IN_STOCK: { label: 'In Stock', cls: 'bg-green-50 text-green-700', rank: 2 },
  LOW: { label: 'Low Stock', cls: 'bg-orange-50 text-orange-600', rank: 1 },
  OUT: { label: 'Out of Stock', cls: 'bg-red-50 text-red-600', rank: 0 },
};

const REASON_LABEL = {
  OPENING: 'Opening stock',
  RESTOCK: 'Restock',
  WASTE: 'Wastage',
  CORRECTION: 'Correction',
  SALE: 'Sold',
  SALE_CANCELLED: 'Sale cancelled (returned)',
};

const EMPTY = { name: '', category: '', unit: 'Kg', currentStock: '', minLevel: '', unitCost: '' };

const inputCls =
  'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600';

const csvCell = (v) => `"${String(v).replace(/"/g, '""')}"`;

function StatCard({ label, value, tone }) {
  return (
    <div className="rounded-xl bg-white p-4 shadow-sm">
      <div className="text-sm text-gray-500">{label}</div>
      <div className={`mt-1 text-2xl font-bold ${tone}`}>{value}</div>
    </div>
  );
}

function Modal({ title, onClose, children, wide = false }) {
  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
      <div
        className={`max-h-[90vh] w-full overflow-y-auto rounded-2xl bg-white p-6 shadow-xl ${
          wide ? 'max-w-3xl' : 'max-w-md'
        }`}
      >
        <div className="flex items-start justify-between gap-4">
          <h2 className="text-lg font-bold">{title}</h2>
          <button
            type="button"
            onClick={onClose}
            className="text-gray-400 hover:text-gray-600"
            aria-label="Close"
          >
            ✕
          </button>
        </div>
        {children}
      </div>
    </div>
  );
}

// Stock history for one ingredient, or for all of them
function HistoryModal({ ingredient, onClose }) {
  const [reason, setReason] = useState('');
  const [page, setPage] = useState(1);
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    let cancelled = false;
    const params = new URLSearchParams({ page });
    if (ingredient) params.set('ingredientId', ingredient.id);
    if (reason) params.set('reason', reason);

    apiFetch(`/api/inventory/movements?${params}`)
      .then((d) => {
        if (!cancelled) {
          setData(d);
          setError('');
        }
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [ingredient, reason, page]);

  return (
    <Modal
      wide
      onClose={onClose}
      title={ingredient ? `Stock history: ${ingredient.name}` : 'Stock history: all ingredients'}
    >
      <div className="mt-3">
        <select
          value={reason}
          onChange={(e) => {
            setReason(e.target.value);
            setPage(1);
          }}
          className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
        >
          <option value="">All changes</option>
          {Object.entries(REASON_LABEL).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </div>

      {error && <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">{error}</div>}

      <div className="mt-3 overflow-x-auto">
        <table className="w-full text-left text-sm">
          <thead className="text-xs text-gray-400">
            <tr>
              <th className="py-2 pr-3">When</th>
              {!ingredient && <th className="pr-3">Ingredient</th>}
              <th className="pr-3">Change</th>
              <th className="pr-3">Reason</th>
              <th className="pr-3">Note</th>
              <th>By</th>
            </tr>
          </thead>
          <tbody>
            {data?.movements.map((m) => (
              <tr key={m.id} className="border-t border-gray-100">
                <td className="whitespace-nowrap py-2 pr-3 text-gray-500">
                  {new Date(m.createdAt).toLocaleString([], {
                    dateStyle: 'medium',
                    timeStyle: 'short',
                  })}
                </td>
                {!ingredient && <td className="pr-3 font-medium">{m.ingredient.name}</td>}
                <td
                  className={`whitespace-nowrap pr-3 font-semibold ${
                    m.change >= 0 ? 'text-green-600' : 'text-red-500'
                  }`}
                >
                  {m.change >= 0 ? '+' : '-'}
                  {qty(Math.abs(m.change))} {m.ingredient.unit}
                </td>
                <td className="whitespace-nowrap pr-3">
                  {REASON_LABEL[m.reason] || m.reason}
                  {m.orderId ? ` (order #${m.orderId})` : ''}
                </td>
                <td className="pr-3 text-gray-500">{m.note || ''}</td>
                <td className="text-gray-500">{m.user ? m.user.name : 'System'}</td>
              </tr>
            ))}
            {data && data.movements.length === 0 && (
              <tr>
                <td colSpan="6" className="py-6 text-center text-gray-400">
                  No stock changes recorded yet.
                </td>
              </tr>
            )}
            {!data && !error && (
              <tr>
                <td colSpan="6" className="py-6 text-center text-gray-400">
                  Loading...
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {data && (
        <div className="mt-3 flex items-center justify-between text-sm text-gray-500">
          <span>
            Page {data.page} of {data.pages} · {data.total} changes
          </span>
          <div className="flex gap-2">
            <button
              onClick={() => setPage(page - 1)}
              disabled={page <= 1}
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
            >
              Previous
            </button>
            <button
              onClick={() => setPage(page + 1)}
              disabled={page >= data.pages}
              className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
            >
              Next
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}

export default function Inventory() {
  const { user } = useAuth();
  const [items, setItems] = useState([]);
  const [stats, setStats] = useState(null);
  const [error, setError] = useState('');

  const [search, setSearch] = useState('');
  const [category, setCategory] = useState('all');
  const [status, setStatus] = useState('all');
  const [sort, setSort] = useState({ key: 'status', dir: 'asc' });
  const [page, setPage] = useState(1);

  const [form, setForm] = useState(null); // add / edit form (null = closed)
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState('');
  const [saving, setSaving] = useState(false);

  const [adjust, setAdjust] = useState(null); // restock / wastage form
  const [adjustError, setAdjustError] = useState('');

  const [history, setHistory] = useState(null); // { ingredient: item or null }
  const [showRestock, setShowRestock] = useState(false);

  async function load() {
    try {
      const d = await apiFetch('/api/inventory');
      setItems(d.items);
      setStats(d.stats);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const categories = useMemo(
    () => [...new Set(items.map((i) => i.category))].sort(),
    [items]
  );

  const visible = useMemo(() => {
    const rows = items.filter(
      (i) =>
        i.name.toLowerCase().includes(search.toLowerCase()) &&
        (category === 'all' || i.category === category) &&
        (status === 'all' || i.status === status)
    );

    const dir = sort.dir === 'asc' ? 1 : -1;
    const value = (i) => {
      if (sort.key === 'status') return STATUS[i.status].rank;
      if (sort.key === 'currentStock') return i.currentStock;
      return String(i[sort.key]).toLowerCase();
    };

    return rows.sort((a, b) => {
      const x = value(a);
      const y = value(b);
      if (x < y) return -dir;
      if (x > y) return dir;
      return a.name.localeCompare(b.name);
    });
  }, [items, search, category, status, sort]);

  const pages = Math.max(1, Math.ceil(visible.length / PAGE_SIZE));
  const current = Math.min(page, pages);
  const pageItems = visible.slice((current - 1) * PAGE_SIZE, current * PAGE_SIZE);

  const alerts = items.filter((i) => i.status !== 'IN_STOCK');

  // Restock list: bring each low or empty ingredient up to twice its minimum level
  const restockRows = useMemo(
    () =>
      items
        .filter((i) => i.status !== 'IN_STOCK')
        .map((i) => {
          const need = Math.max(0, Math.ceil((i.minLevel * 2 - i.currentStock) * 10) / 10);
          return { ...i, need, cost: Math.round(need * i.unitCost) };
        })
        .sort(
          (a, b) =>
            STATUS[a.status].rank - STATUS[b.status].rank || a.name.localeCompare(b.name)
        ),
    [items]
  );
  const restockTotal = restockRows.reduce((s, r) => s + r.cost, 0);

  function toggleSort(key) {
    setSort((s) => (s.key === key ? { key, dir: s.dir === 'asc' ? 'desc' : 'asc' } : { key, dir: 'asc' }));
    setPage(1);
  }

  function SortTh({ field, children }) {
    const active = sort.key === field;
    return (
      <th className="pr-3">
        <button
          onClick={() => toggleSort(field)}
          className={`font-medium hover:text-gray-700 ${active ? 'text-gray-700' : ''}`}
        >
          {children} {active ? (sort.dir === 'asc' ? '▲' : '▼') : ''}
        </button>
      </th>
    );
  }

  // ---------- Add / edit ----------
  function openAdd() {
    setEditingId(null);
    setForm(EMPTY);
    setFormError('');
  }

  function openEdit(item) {
    setEditingId(item.id);
    setForm({
      name: item.name,
      category: item.category,
      unit: item.unit,
      currentStock: item.currentStock,
      minLevel: item.minLevel,
      unitCost: item.unitCost,
    });
    setFormError('');
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      const path = editingId ? `/api/inventory/${editingId}` : '/api/inventory';
      await apiFetch(path, {
        method: editingId ? 'PATCH' : 'POST',
        body: JSON.stringify(form),
      });
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function remove(item) {
    if (!window.confirm(`Delete "${item.name}"? Its recipe lines and stock history are removed too.`)) {
      return;
    }
    try {
      await apiFetch(`/api/inventory/${item.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- Restock / wastage ----------
  function openAdjust(item, type) {
    setAdjust({ item, type, quantity: '', unitCost: item.unitCost, note: '' });
    setAdjustError('');
  }

  async function submitAdjust(e) {
    e.preventDefault();
    setSaving(true);
    setAdjustError('');
    try {
      await apiFetch(`/api/inventory/${adjust.item.id}/adjust`, {
        method: 'POST',
        body: JSON.stringify({
          type: adjust.type,
          quantity: Number(adjust.quantity),
          unitCost: adjust.type === 'RESTOCK' ? adjust.unitCost : undefined,
          note: adjust.note,
        }),
      });
      setAdjust(null);
      await load();
    } catch (err) {
      setAdjustError(err.message);
    } finally {
      setSaving(false);
    }
  }

  const adjustDelta = adjust ? Number(adjust.quantity) || 0 : 0;
  const adjustNext = adjust
    ? adjust.item.currentStock + (adjust.type === 'RESTOCK' ? adjustDelta : -adjustDelta)
    : 0;

  // ---------- Restock list download ----------
  function downloadRestockCsv() {
    const rows = [
      [
        'Ingredient',
        'Category',
        'Unit',
        'Current',
        'Minimum',
        'Suggested order',
        'Unit cost (Ksh)',
        'Estimated cost (Ksh)',
      ],
    ];
    for (const r of restockRows) {
      rows.push([
        r.name,
        r.category,
        r.unit,
        plain(r.currentStock),
        plain(r.minLevel),
        r.need,
        r.unitCost,
        r.cost,
      ]);
    }
    rows.push(['TOTAL', '', '', '', '', '', '', restockTotal]);

    const csv = rows.map((r) => r.map(csvCell).join(',')).join('\r\n');
    const url = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8;' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = `restock-list-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <div className="flex h-screen flex-col bg-gray-50 text-gray-900 md:flex-row">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold">Inventory</h1>
            <p className="text-sm text-gray-500">
              Track ingredients, manage stock levels and avoid shortages
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              onClick={() => setShowRestock(true)}
              className="rounded-lg border border-green-600 px-4 py-2 text-sm font-semibold text-green-700 hover:bg-green-50"
            >
              Restock list{restockRows.length > 0 ? ` (${restockRows.length})` : ''}
            </button>
            <button
              onClick={() => setHistory({ ingredient: null })}
              className="rounded-lg border border-gray-300 px-4 py-2 text-sm font-semibold text-gray-700 hover:bg-gray-50"
            >
              Stock history
            </button>
            <button
              onClick={openAdd}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              + Add Ingredient
            </button>
            <div className="text-right text-sm">
              <div className="font-semibold">{user.name}</div>
              <div className="text-xs text-gray-400">Manager</div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>
        )}

        {stats && (
          <div className="mt-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <StatCard label="Total Ingredients" value={stats.total} tone="text-gray-900" />
            <StatCard label="In Stock" value={stats.inStock} tone="text-green-600" />
            <StatCard label="Low Stock" value={stats.low} tone="text-orange-500" />
            <StatCard label="Out of Stock" value={stats.out} tone="text-red-500" />
          </div>
        )}

        <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_280px]">
          {/* Table */}
          <div className="rounded-xl bg-white p-4 shadow-sm">
            <div className="flex flex-wrap gap-3">
              <input
                value={search}
                onChange={(e) => {
                  setSearch(e.target.value);
                  setPage(1);
                }}
                placeholder="Search ingredients..."
                className="min-w-[180px] flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600"
              />
              <select
                value={category}
                onChange={(e) => {
                  setCategory(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="all">All Categories</option>
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
              <select
                value={status}
                onChange={(e) => {
                  setStatus(e.target.value);
                  setPage(1);
                }}
                className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
              >
                <option value="all">Stock Status</option>
                <option value="IN_STOCK">In Stock</option>
                <option value="LOW">Low Stock</option>
                <option value="OUT">Out of Stock</option>
              </select>
            </div>

            <div className="mt-4 overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-gray-400">
                  <tr>
                    <SortTh field="name">Ingredient</SortTh>
                    <SortTh field="category">Category</SortTh>
                    <th className="pr-3">Unit</th>
                    <SortTh field="currentStock">Current</SortTh>
                    <th className="pr-3">Min</th>
                    <SortTh field="status">Status</SortTh>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {pageItems.map((i) => (
                    <tr key={i.id} className="border-t border-gray-100">
                      <td className="py-3 pr-3 font-medium">{i.name}</td>
                      <td className="pr-3 text-gray-500">{i.category}</td>
                      <td className="pr-3 text-gray-500">{i.unit}</td>
                      <td className="pr-3">{qty(i.currentStock)}</td>
                      <td className="pr-3 text-gray-500">{qty(i.minLevel)}</td>
                      <td className="pr-3">
                        <span
                          className={`whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-medium ${STATUS[i.status].cls}`}
                        >
                          {STATUS[i.status].label}
                        </span>
                      </td>
                      <td className="whitespace-nowrap text-xs font-semibold">
                        <button
                          onClick={() => openAdjust(i, 'RESTOCK')}
                          className="mr-3 text-green-600 hover:underline"
                        >
                          Restock
                        </button>
                        <button
                          onClick={() => openAdjust(i, 'WASTE')}
                          className="mr-3 text-orange-600 hover:underline"
                        >
                          Wastage
                        </button>
                        <button
                          onClick={() => setHistory({ ingredient: i })}
                          className="mr-3 text-gray-600 hover:underline"
                        >
                          History
                        </button>
                        <button
                          onClick={() => openEdit(i)}
                          className="mr-3 text-green-600 hover:underline"
                        >
                          Edit
                        </button>
                        <button
                          onClick={() => remove(i)}
                          className="text-red-500 hover:underline"
                        >
                          Delete
                        </button>
                      </td>
                    </tr>
                  ))}
                  {visible.length === 0 && (
                    <tr>
                      <td colSpan="7" className="py-6 text-center text-gray-400">
                        No ingredients found.
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>

            <div className="mt-3 flex items-center justify-between text-sm text-gray-500">
              <span>
                Showing {visible.length === 0 ? 0 : (current - 1) * PAGE_SIZE + 1} to{' '}
                {Math.min(current * PAGE_SIZE, visible.length)} of {visible.length} ingredients
              </span>
              <div className="flex gap-2">
                <button
                  onClick={() => setPage(current - 1)}
                  disabled={current <= 1}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Previous
                </button>
                <button
                  onClick={() => setPage(current + 1)}
                  disabled={current >= pages}
                  className="rounded-lg border border-gray-200 px-3 py-1.5 disabled:opacity-40"
                >
                  Next
                </button>
              </div>
            </div>
          </div>

          {/* Side panels */}
          <div className="space-y-4">
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <h3 className="font-semibold">Low Stock Alerts</h3>
              <div className="mt-3 space-y-3">
                {alerts.length === 0 && (
                  <p className="text-sm text-gray-400">Everything is well stocked.</p>
                )}
                {alerts.map((i) => (
                  <div key={i.id} className="flex items-center justify-between gap-2 text-sm">
                    <span>{i.name}</span>
                    <span className="flex items-center gap-2">
                      <span className={`rounded-full px-2 py-0.5 text-xs ${STATUS[i.status].cls}`}>
                        {qty(i.currentStock)} {i.unit}
                      </span>
                      <button
                        onClick={() => openAdjust(i, 'RESTOCK')}
                        className="text-xs font-semibold text-green-600 hover:underline"
                      >
                        Restock
                      </button>
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {stats && (
              <div className="rounded-xl bg-white p-4 shadow-sm">
                <div className="text-sm text-gray-500">Stock Value</div>
                <div className="mt-1 text-2xl font-bold">{ksh(stats.stockValue)}</div>
                <div className="text-xs text-gray-400">Total value of current inventory</div>
              </div>
            )}
          </div>
        </div>
      </main>

      {/* Add / edit ingredient */}
      {form && (
        <Modal
          title={editingId ? 'Edit Ingredient' : 'Add Ingredient'}
          onClose={() => setForm(null)}
        >
          <form onSubmit={save}>
            {formError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">{formError}</div>
            )}

            <label className="mt-4 block text-sm font-medium">Name</label>
            <input
              className={inputCls}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium">Category</label>
                <input
                  className={inputCls}
                  list="cat-options"
                  value={form.category}
                  onChange={(e) => setForm({ ...form, category: e.target.value })}
                  required
                />
                <datalist id="cat-options">
                  {categories.map((c) => (
                    <option key={c} value={c} />
                  ))}
                </datalist>
              </div>
              <div>
                <label className="block text-sm font-medium">Unit</label>
                <select
                  className={inputCls}
                  value={form.unit}
                  onChange={(e) => setForm({ ...form, unit: e.target.value })}
                >
                  <option>Kg</option>
                  <option>Ltrs</option>
                  <option>Pcs</option>
                </select>
              </div>
            </div>

            <div className="mt-3 grid grid-cols-3 gap-3">
              <div>
                <label className="block text-sm font-medium">Current</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  className={inputCls}
                  value={form.currentStock}
                  onChange={(e) => setForm({ ...form, currentStock: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Minimum</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  className={inputCls}
                  value={form.minLevel}
                  onChange={(e) => setForm({ ...form, minLevel: e.target.value })}
                  required
                />
              </div>
              <div>
                <label className="block text-sm font-medium">Cost/unit</label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  className={inputCls}
                  value={form.unitCost}
                  onChange={(e) => setForm({ ...form, unitCost: e.target.value })}
                  required
                />
              </div>
            </div>

            {editingId && (
              <p className="mt-3 text-xs text-gray-400">
                To record a delivery or lost stock, use Restock or Wastage instead, so the
                history shows why the amount changed. A change made here is saved as a
                correction.
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg px-4 py-2 text-sm text-gray-500 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Restock / wastage */}
      {adjust && (
        <Modal
          title={`${adjust.type === 'RESTOCK' ? 'Restock' : 'Record wastage'}: ${adjust.item.name}`}
          onClose={() => setAdjust(null)}
        >
          <form onSubmit={submitAdjust}>
            <p className="mt-1 text-sm text-gray-500">
              Current stock: {qty(adjust.item.currentStock)} {adjust.item.unit}
            </p>

            {adjustError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">
                {adjustError}
              </div>
            )}

            <label className="mt-4 block text-sm font-medium">
              {adjust.type === 'RESTOCK' ? 'Quantity received' : 'Quantity lost'} (
              {adjust.item.unit})
            </label>
            <input
              type="number"
              step="any"
              min="0"
              className={inputCls}
              value={adjust.quantity}
              onChange={(e) => setAdjust({ ...adjust, quantity: e.target.value })}
              required
              autoFocus
            />

            {adjust.type === 'RESTOCK' && (
              <>
                <label className="mt-3 block text-sm font-medium">
                  Price paid per {adjust.item.unit} (Ksh, optional)
                </label>
                <input
                  type="number"
                  step="any"
                  min="0"
                  className={inputCls}
                  value={adjust.unitCost}
                  onChange={(e) => setAdjust({ ...adjust, unitCost: e.target.value })}
                />
                <p className="mt-1 text-xs text-gray-400">
                  Updates the cost of this ingredient, which the profit estimate uses.
                </p>
              </>
            )}

            <label className="mt-3 block text-sm font-medium">
              {adjust.type === 'WASTE' ? 'Reason' : 'Note (optional)'}
            </label>
            <input
              className={inputCls}
              value={adjust.note}
              onChange={(e) => setAdjust({ ...adjust, note: e.target.value })}
              placeholder={adjust.type === 'WASTE' ? 'Spoiled, dropped, expired...' : 'Supplier or delivery note'}
              maxLength={200}
              required={adjust.type === 'WASTE'}
            />

            {adjustDelta > 0 && (
              <p
                className={`mt-3 text-sm font-semibold ${
                  adjustNext < 0 ? 'text-red-500' : 'text-gray-700'
                }`}
              >
                New stock: {qty(adjustNext)} {adjust.item.unit}
              </p>
            )}

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setAdjust(null)}
                className="rounded-lg px-4 py-2 text-sm text-gray-500 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : adjust.type === 'RESTOCK' ? 'Add stock' : 'Record wastage'}
              </button>
            </div>
          </form>
        </Modal>
      )}

      {/* Stock history */}
      {history && (
        <HistoryModal ingredient={history.ingredient} onClose={() => setHistory(null)} />
      )}

      {/* Restock list */}
      {showRestock && (
        <Modal wide title="Restock list" onClose={() => setShowRestock(false)}>
          <p className="mt-1 text-sm text-gray-500">
            Ingredients that are low or out of stock. The suggested amount brings each one up to
            twice its minimum level.
          </p>

          <div className="mt-4 overflow-x-auto">
            <table className="w-full text-left text-sm">
              <thead className="text-xs text-gray-400">
                <tr>
                  <th className="py-2 pr-3">Ingredient</th>
                  <th className="pr-3">Current</th>
                  <th className="pr-3">Minimum</th>
                  <th className="pr-3">Order</th>
                  <th className="pr-3">Unit cost</th>
                  <th>Estimated cost</th>
                </tr>
              </thead>
              <tbody>
                {restockRows.map((r) => (
                  <tr key={r.id} className="border-t border-gray-100">
                    <td className="py-2 pr-3 font-medium">{r.name}</td>
                    <td className="pr-3">
                      {qty(r.currentStock)} {r.unit}
                    </td>
                    <td className="pr-3 text-gray-500">
                      {qty(r.minLevel)} {r.unit}
                    </td>
                    <td className="pr-3 font-semibold">
                      {qty(r.need)} {r.unit}
                    </td>
                    <td className="pr-3 text-gray-500">{ksh(r.unitCost)}</td>
                    <td>{ksh(r.cost)}</td>
                  </tr>
                ))}
                {restockRows.length === 0 && (
                  <tr>
                    <td colSpan="6" className="py-6 text-center text-gray-400">
                      Nothing to restock. Everything is above its minimum level.
                    </td>
                  </tr>
                )}
              </tbody>
              {restockRows.length > 0 && (
                <tfoot>
                  <tr className="border-t-2 border-gray-200 font-bold">
                    <td className="py-2" colSpan="5">
                      Estimated total
                    </td>
                    <td>{ksh(restockTotal)}</td>
                  </tr>
                </tfoot>
              )}
            </table>
          </div>

          <div className="mt-5 flex justify-end gap-3">
            <button
              onClick={() => setShowRestock(false)}
              className="rounded-lg px-4 py-2 text-sm text-gray-500 hover:bg-gray-50"
            >
              Close
            </button>
            <button
              onClick={downloadRestockCsv}
              disabled={restockRows.length === 0}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
            >
              Download CSV
            </button>
          </div>
        </Modal>
      )}
    </div>
  );
}