import { useEffect, useState } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { useSettings } from '../context/SettingsContext';
import { apiFetch } from '../api';

const inputCls =
  'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600';

function Notice({ note }) {
  if (!note) return null;
  return (
    <div
      className={`mt-3 rounded-lg p-2 text-sm ${
        note.type === 'success' ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
      }`}
    >
      {note.text}
    </div>
  );
}

export default function Settings() {
  const { user } = useAuth();
  const { settings, reload } = useSettings();
  const isManager = user.role === 'MANAGER';

  // Business settings
  const [business, setBusiness] = useState({
    businessName: settings.businessName,
    taxRate: String(settings.taxRate),
  });
  const [bizNote, setBizNote] = useState(null);
  const [bizSaving, setBizSaving] = useState(false);

  useEffect(() => {
    setBusiness({ businessName: settings.businessName, taxRate: String(settings.taxRate) });
  }, [settings]);

  async function saveBusiness(e) {
    e.preventDefault();
    setBizSaving(true);
    setBizNote(null);
    try {
      await apiFetch('/api/settings', {
        method: 'PUT',
        body: JSON.stringify({
          businessName: business.businessName,
          taxRate: Number(business.taxRate),
        }),
      });
      await reload();
      setBizNote({ type: 'success', text: 'Settings saved.' });
    } catch (err) {
      setBizNote({ type: 'error', text: err.message });
    } finally {
      setBizSaving(false);
    }
  }

  // Change password
  const [pw, setPw] = useState({ current: '', next: '', confirm: '' });
  const [pwNote, setPwNote] = useState(null);
  const [pwSaving, setPwSaving] = useState(false);

  async function changePassword(e) {
    e.preventDefault();
    setPwNote(null);
    if (pw.next !== pw.confirm) {
      setPwNote({ type: 'error', text: 'The new passwords do not match.' });
      return;
    }
    setPwSaving(true);
    try {
      await apiFetch('/api/auth/change-password', {
        method: 'POST',
        body: JSON.stringify({ currentPassword: pw.current, newPassword: pw.next }),
      });
      setPw({ current: '', next: '', confirm: '' });
      setPwNote({ type: 'success', text: 'Password changed.' });
    } catch (err) {
      setPwNote({ type: 'error', text: err.message });
    } finally {
      setPwSaving(false);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-gray-50 text-gray-900 md:flex-row">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">Settings</h1>
            <p className="text-sm text-gray-500">Business details and your account</p>
          </div>
          <div className="text-right text-sm">
            <div className="font-semibold">{user.name}</div>
            <div className="text-xs text-gray-400">
              {isManager ? 'Manager' : 'Cashier'}
            </div>
          </div>
        </div>

        <div className="mt-6 grid max-w-4xl gap-6 lg:grid-cols-2">
          {isManager && (
            <form onSubmit={saveBusiness} className="h-fit rounded-xl bg-white p-5 shadow-sm">
              <h2 className="font-semibold">Business</h2>

              <label className="mt-4 block text-sm font-medium">Business name</label>
              <input
                className={inputCls}
                value={business.businessName}
                onChange={(e) => setBusiness({ ...business, businessName: e.target.value })}
                maxLength={60}
                required
              />
              <p className="mt-1 text-xs text-gray-400">Shown at the top of every receipt.</p>

              <label className="mt-4 block text-sm font-medium">Tax rate (%)</label>
              <input
                type="number"
                min="0"
                max="100"
                step="0.01"
                className={inputCls}
                value={business.taxRate}
                onChange={(e) => setBusiness({ ...business, taxRate: e.target.value })}
                required
              />
              <p className="mt-1 text-xs text-gray-400">
                Applies to new orders only. Old orders keep the tax they were sold with. Check
                which rate applies to your business (VAT is commonly 16% in Kenya).
              </p>

              <Notice note={bizNote} />

              <button
                type="submit"
                disabled={bizSaving}
                className="mt-4 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {bizSaving ? 'Saving...' : 'Save settings'}
              </button>
            </form>
          )}

          <form onSubmit={changePassword} className="h-fit rounded-xl bg-white p-5 shadow-sm">
            <h2 className="font-semibold">Change my password</h2>

            <label className="mt-4 block text-sm font-medium">Current password</label>
            <input
              type="password"
              className={inputCls}
              value={pw.current}
              onChange={(e) => setPw({ ...pw, current: e.target.value })}
              autoComplete="current-password"
              required
            />

            <label className="mt-3 block text-sm font-medium">New password</label>
            <input
              type="password"
              className={inputCls}
              value={pw.next}
              onChange={(e) => setPw({ ...pw, next: e.target.value })}
              autoComplete="new-password"
              minLength={8}
              required
            />

            <label className="mt-3 block text-sm font-medium">Confirm new password</label>
            <input
              type="password"
              className={inputCls}
              value={pw.confirm}
              onChange={(e) => setPw({ ...pw, confirm: e.target.value })}
              autoComplete="new-password"
              minLength={8}
              required
            />
            <p className="mt-1 text-xs text-gray-400">At least 8 characters.</p>

            <Notice note={pwNote} />

            <button
              type="submit"
              disabled={pwSaving}
              className="mt-4 rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
            >
              {pwSaving ? 'Saving...' : 'Change password'}
            </button>
          </form>
        </div>
      </main>
    </div>
  );
}