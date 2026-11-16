import { useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import Sidebar from '../components/Sidebar';
import ReceiptView from '../components/ReceiptView';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';
import { useSettings } from '../context/SettingsContext';


const PAY_METHODS = [
  { value: 'MPESA', label: 'Mpesa' },
  { value: 'CASH', label: 'Cash' },
  { value: 'OTHER', label: 'Other' },
];

const ksh = (n) => `Ksh ${Number(n).toLocaleString()}`;

function ItemImage({ item }) {
  const [broken, setBroken] = useState(false);

  if (item.imageUrl && !broken) {
    return (
      <img
        src={item.imageUrl}
        alt={item.name}
        onError={() => setBroken(true)}
        className="h-14 w-14 rounded-full object-cover"
      />
    );
  }
  return (
    <div className="flex h-14 w-14 items-center justify-center rounded-full bg-green-50 text-xl font-bold text-green-700">
      {item.name[0]}
    </div>
  );
}

export default function Cashier() {
  const { user } = useAuth();
  const { settings } = useSettings();
  const [categories, setCategories] = useState([]);
  const [items, setItems] = useState([]);
  const [activeCat, setActiveCat] = useState('all');
  const [search, setSearch] = useState('');
  const [cart, setCart] = useState([]);
  const [payMethod, setPayMethod] = useState('MPESA');
  const [received, setReceived] = useState('');
  const [status, setStatus] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  // Mandatory receipt: the order whose receipt must be handled before moving on.
  // It is kept in sessionStorage so a page refresh brings the pop-up back.
  const [receiptId, setReceiptId] = useState(() => {
    try {
      return Number(sessionStorage.getItem('pendingReceipt')) || null;
    } catch {
      return null;
    }
  });
  const [receiptOrder, setReceiptOrder] = useState(null);
  const [receiptError, setReceiptError] = useState('');
  const [reloadKey, setReloadKey] = useState(0);
  const [printed, setPrinted] = useState(false);

  async function loadMenu() {
    try {
      const d = await apiFetch('/api/menu');
      setCategories(d.categories);
      setItems(d.items);
    } catch (e) {
      setStatus({ type: 'error', text: e.message });
    }
  }

  useEffect(() => {
    loadMenu();
  }, []);

  // Load the full order for the receipt
  useEffect(() => {
    if (!receiptId) return;
    let cancelled = false;
    setReceiptOrder(null);
    setReceiptError('');
    setPrinted(false);
    apiFetch(`/api/orders/${receiptId}`)
      .then((o) => {
        if (!cancelled) setReceiptOrder(o);
      })
      .catch((e) => {
        if (!cancelled) setReceiptError(e.message);
      });
    return () => {
      cancelled = true;
    };
  }, [receiptId, reloadKey]);

  // Open the print dialog automatically as soon as the receipt is ready
  useEffect(() => {
    if (!receiptOrder) return;
    const t = setTimeout(() => window.print(), 400);
    return () => clearTimeout(t);
  }, [receiptOrder]);

  // The print dialog was opened and closed: allow the next order
  useEffect(() => {
    const onAfterPrint = () => setPrinted(true);
    window.addEventListener('afterprint', onAfterPrint);
    return () => window.removeEventListener('afterprint', onAfterPrint);
  }, []);

  function finishReceipt() {
    try {
      sessionStorage.removeItem('pendingReceipt');
    } catch {
      // ignore
    }
    setReceiptId(null);
    setReceiptOrder(null);
    setPrinted(false);
  }

  const visible = useMemo(
    () =>
      items.filter(
        (i) =>
          (activeCat === 'all' || i.categoryId === activeCat) &&
          i.name.toLowerCase().includes(search.toLowerCase())
      ),
    [items, activeCat, search]
  );

  function addToCart(item) {
    setStatus(null);
    setCart((prev) => {
      const found = prev.find((l) => l.item.id === item.id);
      const inCart = found ? found.quantity : 0;
      if (item.maxServings != null && inCart >= item.maxServings) return prev;
      if (found) {
        return prev.map((l) =>
          l.item.id === item.id ? { ...l, quantity: l.quantity + 1 } : l
        );
      }
      return [...prev, { item, quantity: 1 }];
    });
  }

  function changeQty(id, delta) {
    setCart((prev) =>
      prev
        .map((l) => {
          if (l.item.id !== id) return l;
          const next = l.quantity + delta;
          if (delta > 0 && l.item.maxServings != null && next > l.item.maxServings) {
            return l;
          }
          return { ...l, quantity: next };
        })
        .filter((l) => l.quantity > 0)
    );
  }

  function removeLine(id) {
    setCart((prev) => prev.filter((l) => l.item.id !== id));
  }

  const subtotal = cart.reduce((s, l) => s + l.item.price * l.quantity, 0);
  const tax = Math.round((subtotal * settings.taxRate) / 100);
  const total = subtotal + tax;

  const receivedNum = Number(received);
  const change = receivedNum - total;
  const cashOk = payMethod !== 'CASH' || (received !== '' && receivedNum >= total);

  async function checkout() {
    setSubmitting(true);
    setStatus(null);
    try {
      const order = await apiFetch('/api/orders', {
        method: 'POST',
        body: JSON.stringify({
          payMethod,
          amountReceived: payMethod === 'CASH' ? receivedNum : undefined,
          items: cart.map((l) => ({ menuItemId: l.item.id, quantity: l.quantity })),
        }),
      });
      setCart([]);
      setReceived('');
      setStatus({
        type: 'success',
        text: `Order #${order.id} saved. Total ${ksh(order.total)}`,
      });

      // The receipt step is mandatory: remember it and open the pop-up
      try {
        sessionStorage.setItem('pendingReceipt', String(order.id));
      } catch {
        // ignore
      }
      setReceiptId(order.id);
    } catch (e) {
      setStatus({ type: 'error', text: e.message });
    } finally {
      setSubmitting(false);
      loadMenu(); // refresh what is still in stock
    }
  }

  return (
    <div className="flex h-screen bg-gray-50 text-gray-900">
      <Sidebar />

      {/* Main */}
      <main className="flex flex-1 flex-col overflow-hidden">
        <header className="flex items-center justify-between gap-4 p-4">
          <input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search menu..."
            className="w-full max-w-sm rounded-full border border-gray-200 bg-white px-4 py-2 text-sm outline-none focus:border-green-600"
          />
          <div className="text-right text-sm">
            <div className="font-semibold">{user.name}</div>
            <div className="text-xs text-gray-400">
              {user.role === 'MANAGER' ? 'Manager' : 'Cashier'}
            </div>
          </div>
        </header>

        {/* Category tabs */}
        <div className="flex gap-3 overflow-x-auto px-4 pb-2">
          {[{ id: 'all', name: 'All' }, ...categories].map((c) => (
            <button
              key={c.id}
              onClick={() => setActiveCat(c.id)}
              className={`whitespace-nowrap rounded-xl border px-5 py-3 text-sm font-medium ${
                activeCat === c.id
                  ? 'border-green-600 bg-green-50 text-green-700'
                  : 'border-gray-200 bg-white text-gray-600 hover:bg-gray-50'
              }`}
            >
              {c.name}
            </button>
          ))}
        </div>

        {/* Menu grid */}
        <div className="flex-1 overflow-y-auto p-4">
          <h2 className="mb-4 font-semibold">Menu</h2>
          <div className="grid grid-cols-2 gap-4 lg:grid-cols-3 xl:grid-cols-4">
            {visible.map((item) => (
              <div
                key={item.id}
                className={`flex flex-col items-center rounded-xl bg-white p-4 text-center shadow-sm ${
                  item.available ? '' : 'opacity-60'
                }`}
              >
                <ItemImage item={item} />
                <div className="mt-3 text-sm font-medium">{item.name}</div>
                <div className="mt-1 text-sm font-semibold text-green-600">
                  {ksh(item.price)}
                </div>
                {item.available && item.maxServings != null && item.maxServings <= 5 && (
                  <div className="mt-1 text-xs font-medium text-orange-500">
                    Only {item.maxServings} left
                  </div>
                )}
                <button
                  onClick={() => addToCart(item)}
                  disabled={!item.available}
                  className="mt-3 w-full rounded-full bg-green-600 py-1.5 text-sm font-semibold text-white hover:bg-green-700 disabled:cursor-not-allowed disabled:bg-gray-300 disabled:hover:bg-gray-300"
                >
                  {item.available ? '+ Add' : 'Out of stock'}
                </button>
              </div>
            ))}
            {visible.length === 0 && (
              <p className="col-span-full text-sm text-gray-400">No items found.</p>
            )}
          </div>
        </div>
      </main>

      {/* Order panel */}
      <aside className="flex w-80 flex-col border-l border-gray-100 bg-white p-5">
        <h2 className="text-lg font-bold">Order Details</h2>
        <p className="text-xs text-gray-400">{new Date().toLocaleString()}</p>

        <div className="mt-4 flex-1 overflow-y-auto">
          {cart.length === 0 && (
            <p className="text-sm text-gray-400">No items yet. Tap Add on a menu item.</p>
          )}
          {cart.map((l) => (
            <div
              key={l.item.id}
              className="flex items-center justify-between border-b border-gray-100 py-3"
            >
              <div>
                <div className="text-sm font-medium">{l.item.name}</div>
                <div className="text-xs font-semibold text-green-600">
                  {ksh(l.item.price * l.quantity)}
                </div>
                <div className="mt-1 flex items-center gap-2">
                  <button
                    onClick={() => changeQty(l.item.id, -1)}
                    className="h-6 w-6 rounded border border-gray-200 text-sm"
                  >
                    −
                  </button>
                  <span className="text-sm">{l.quantity}</span>
                  <button
                    onClick={() => changeQty(l.item.id, 1)}
                    className="h-6 w-6 rounded border border-gray-200 text-sm"
                  >
                    +
                  </button>
                </div>
              </div>
              <button
                onClick={() => removeLine(l.item.id)}
                className="text-gray-300 hover:text-red-500"
                aria-label="Remove item"
              >
                ✕
              </button>
            </div>
          ))}
        </div>

        <div className="space-y-1 border-t border-gray-100 pt-3 text-sm">
          <div className="flex justify-between text-gray-500">
            <span>Subtotal</span>
            <span>{ksh(subtotal)}</span>
          </div>
          <div className="flex justify-between text-gray-500">
            <span>Tax ({settings.taxRate}%)</span>
            <span>{ksh(tax)}</span>
          </div>
          <div className="flex justify-between pt-2 text-lg font-bold">
            <span>Total</span>
            <span>{ksh(total)}</span>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2">
          {PAY_METHODS.map((p) => (
            <button
              key={p.value}
              onClick={() => setPayMethod(p.value)}
              className={`rounded-lg border py-2 text-sm font-medium ${
                payMethod === p.value
                  ? 'border-green-600 bg-green-50 text-green-700'
                  : 'border-gray-200 text-gray-500'
              }`}
            >
              {p.label}
            </button>
          ))}
        </div>

        {payMethod === 'CASH' && (
          <div className="mt-3">
            <label className="text-xs font-medium text-gray-500">Amount received (Ksh)</label>
            <input
              type="number"
              min="0"
              value={received}
              onChange={(e) => setReceived(e.target.value)}
              className="mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600"
            />
            {received !== '' && cart.length > 0 && (
              <div
                className={`mt-1 text-sm font-semibold ${
                  change >= 0 ? 'text-green-600' : 'text-red-500'
                }`}
              >
                {change >= 0 ? `Change due: ${ksh(change)}` : `Short by ${ksh(-change)}`}
              </div>
            )}
          </div>
        )}

        {status && (
          <div
            className={`mt-3 rounded-lg p-3 text-sm ${
              status.type === 'success'
                ? 'bg-green-50 text-green-700'
                : 'bg-red-50 text-red-600'
            }`}
          >
            {status.text}
          </div>
        )}

        <button
          onClick={checkout}
          disabled={cart.length === 0 || submitting || !cashOk}
          className="mt-3 w-full rounded-xl bg-green-600 py-3 font-semibold text-white hover:bg-green-700 disabled:opacity-50"
        >
          {submitting ? 'Saving...' : `Checkout • ${ksh(total)}`}
        </button>
      </aside>

      {/* Mandatory receipt pop-up: no close button, no click-outside, no Esc */}
      {receiptId &&
        createPortal(
          <div className="receipt-overlay fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
            <div className="flex max-h-[95vh] w-full max-w-sm flex-col rounded-2xl bg-gray-100 p-4 shadow-xl">
              <div className="no-print mb-3 text-center">
                <div className="text-sm font-semibold text-green-700">
                  Order #{receiptId} saved
                </div>
                <div className="text-xs text-gray-500">
                  Print the receipt before starting a new order.
                </div>
              </div>

              <div className="overflow-y-auto">
                {receiptError ? (
                  <div className="no-print rounded-lg bg-red-50 p-3 text-sm text-red-600">
                    <div>Could not load the receipt: {receiptError}</div>
                    <button
                      onClick={() => setReloadKey((k) => k + 1)}
                      className="mt-2 font-semibold underline"
                    >
                      Try again
                    </button>
                  </div>
                ) : receiptOrder ? (
                  <ReceiptView order={receiptOrder} />
                ) : (
                  <p className="no-print text-center text-sm text-gray-400">
                    Preparing receipt...
                  </p>
                )}
              </div>

              {receiptOrder && receiptOrder.amountReceived != null && (
                <div className="no-print mt-3 rounded-lg bg-green-50 p-3 text-center text-sm font-semibold text-green-700">
                  Give change: {ksh(receiptOrder.amountReceived - receiptOrder.total)}
                </div>
              )}

              <div className="no-print mt-3 flex gap-2">
                <button
                  onClick={() => window.print()}
                  disabled={!receiptOrder}
                  className="flex-1 rounded-lg border border-green-600 py-2.5 text-sm font-semibold text-green-700 hover:bg-green-50 disabled:opacity-50"
                >
                  {printed ? 'Print again' : 'Print receipt'}
                </button>
                <button
                  onClick={finishReceipt}
                  disabled={!printed}
                  className="flex-1 rounded-lg bg-green-600 py-2.5 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-40"
                >
                  New order
                </button>
              </div>
              {!printed && receiptOrder && (
                <p className="no-print mt-2 text-center text-xs text-gray-400">
                  "New order" unlocks after the print dialog has been used.
                </p>
              )}
            </div>
          </div>,
          document.body
        )}
    </div>
  );
}