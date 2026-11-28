import { useEffect, useState } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';

const EMPTY = { name: '', email: '', password: '', role: 'CASHIER' };
const inputCls =
  'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600';

export default function Users() {
  const { user: me } = useAuth();
  const [users, setUsers] = useState(null);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);

  // Add / edit form (null = closed)
  const [form, setForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [formError, setFormError] = useState('');

  // Reset password (null = closed)
  const [pwUser, setPwUser] = useState(null);
  const [newPw, setNewPw] = useState('');
  const [pwError, setPwError] = useState('');

  async function load() {
    try {
      setUsers(await apiFetch('/api/users'));
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  function openAdd() {
    setEditingId(null);
    setForm(EMPTY);
    setFormError('');
  }

  function openEdit(u) {
    setEditingId(u.id);
    setForm({ name: u.name, email: u.email, password: '', role: u.role });
    setFormError('');
  }

  async function save(e) {
    e.preventDefault();
    setSaving(true);
    setFormError('');
    try {
      if (editingId) {
        await apiFetch(`/api/users/${editingId}`, {
          method: 'PATCH',
          body: JSON.stringify({ name: form.name, email: form.email, role: form.role }),
        });
      } else {
        await apiFetch('/api/users', { method: 'POST', body: JSON.stringify(form) });
      }
      setForm(null);
      await load();
    } catch (err) {
      setFormError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(u) {
    const action = u.active ? 'Deactivate' : 'Reactivate';
    if (!window.confirm(`${action} ${u.name}?`)) return;
    try {
      await apiFetch(`/api/users/${u.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ active: !u.active }),
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function resetPassword(e) {
    e.preventDefault();
    setSaving(true);
    setPwError('');
    try {
      await apiFetch(`/api/users/${pwUser.id}/reset-password`, {
        method: 'POST',
        body: JSON.stringify({ password: newPw }),
      });
      setPwUser(null);
      setNewPw('');
    } catch (err) {
      setPwError(err.message);
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="flex h-screen flex-col bg-gray-50 text-gray-900 md:flex-row">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">Users</h1>
            <p className="text-sm text-gray-500">
              Create staff accounts and control who can log in
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={openAdd}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700"
            >
              + Add User
            </button>
            <div className="text-right text-sm">
              <div className="font-semibold">{me.name}</div>
              <div className="text-xs text-gray-400">Manager</div>
            </div>
          </div>
        </div>

        {error && (
          <div className="mt-4 rounded-lg bg-red-50 p-3 text-sm text-red-600">{error}</div>
        )}
        {!users && !error && <p className="mt-6 text-sm text-gray-400">Loading...</p>}

        {users && (
          <div className="mt-6 rounded-xl bg-white p-4 shadow-sm">
            <div className="overflow-x-auto">
              <table className="w-full text-left text-sm">
                <thead className="text-xs text-gray-400">
                  <tr>
                    <th className="py-2 pr-3">Name</th>
                    <th className="pr-3">Email</th>
                    <th className="pr-3">Role</th>
                    <th className="pr-3">Orders</th>
                    <th className="pr-3">Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody>
                  {users.map((u) => (
                    <tr
                      key={u.id}
                      className={`border-t border-gray-100 ${u.active ? '' : 'opacity-60'}`}
                    >
                      <td className="py-3 pr-3 font-medium">
                        {u.name}
                        {u.id === me.id && (
                          <span className="ml-2 text-xs text-gray-400">(you)</span>
                        )}
                      </td>
                      <td className="pr-3 text-gray-500">{u.email}</td>
                      <td className="pr-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            u.role === 'MANAGER'
                              ? 'bg-purple-50 text-purple-700'
                              : 'bg-gray-100 text-gray-600'
                          }`}
                        >
                          {u.role === 'MANAGER' ? 'Manager' : 'Cashier'}
                        </span>
                      </td>
                      <td className="pr-3 text-gray-500">{u._count.orders}</td>
                      <td className="pr-3">
                        <span
                          className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                            u.active ? 'bg-green-50 text-green-700' : 'bg-red-50 text-red-600'
                          }`}
                        >
                          {u.active ? 'Active' : 'Deactivated'}
                        </span>
                      </td>
                      <td className="whitespace-nowrap">
                        <button
                          onClick={() => openEdit(u)}
                          className="mr-3 text-xs font-semibold text-green-600 hover:underline"
                        >
                          Edit
                        </button>
                        {u.id !== me.id && (
                          <>
                            <button
                              onClick={() => {
                                setPwUser(u);
                                setNewPw('');
                                setPwError('');
                              }}
                              className="mr-3 text-xs font-semibold text-green-600 hover:underline"
                            >
                              Reset password
                            </button>
                            <button
                              onClick={() => toggleActive(u)}
                              className={`text-xs font-semibold hover:underline ${
                                u.active ? 'text-red-500' : 'text-gray-600'
                              }`}
                            >
                              {u.active ? 'Deactivate' : 'Reactivate'}
                            </button>
                          </>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}
      </main>

      {/* Add / Edit user */}
      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form onSubmit={save} className="w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h2 className="text-lg font-bold">{editingId ? 'Edit User' : 'Add User'}</h2>

            {formError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">
                {formError}
              </div>
            )}

            <label className="mt-4 block text-sm font-medium">Full name</label>
            <input
              className={inputCls}
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
              required
            />

            <label className="mt-3 block text-sm font-medium">Email</label>
            <input
              type="email"
              className={inputCls}
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
              required
            />

            <label className="mt-3 block text-sm font-medium">Role</label>
            <select
              className={inputCls}
              value={form.role}
              onChange={(e) => setForm({ ...form, role: e.target.value })}
              disabled={editingId === me.id}
            >
              <option value="CASHIER">Cashier</option>
              <option value="MANAGER">Manager</option>
            </select>
            {editingId === me.id && (
              <p className="mt-1 text-xs text-gray-400">You cannot change your own role.</p>
            )}

            {!editingId && (
              <>
                <label className="mt-3 block text-sm font-medium">Temporary password</label>
                <input
                  type="password"
                  className={inputCls}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  autoComplete="new-password"
                  minLength={8}
                  required
                />
                <p className="mt-1 text-xs text-gray-400">
                  At least 8 characters. Ask the user to change it in Settings after logging in.
                </p>
              </>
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
        </div>
      )}

      {/* Reset password */}
      {pwUser && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={resetPassword}
            className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold">Reset password</h2>
            <p className="mt-1 text-sm text-gray-500">
              Set a new password for {pwUser.name}.
            </p>

            {pwError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">{pwError}</div>
            )}

            <label className="mt-4 block text-sm font-medium">New password</label>
            <input
              type="password"
              className={inputCls}
              value={newPw}
              onChange={(e) => setNewPw(e.target.value)}
              autoComplete="new-password"
              minLength={8}
              required
            />

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setPwUser(null)}
                className="rounded-lg px-4 py-2 text-sm text-gray-500 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Set password'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}