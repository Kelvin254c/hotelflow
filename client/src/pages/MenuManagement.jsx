import { useEffect, useMemo, useState } from 'react';
import Sidebar from '../components/Sidebar';
import { useAuth } from '../context/AuthContext';
import { apiFetch } from '../api';

const ksh = (n) => `Ksh ${Number(n).toLocaleString()}`;

const EMPTY_ITEM = { name: '', price: '', categoryId: '', imageUrl: '', active: true };
const inputCls =
  'mt-1 w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600';

export default function MenuManagement() {
  const { user } = useAuth();
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [search, setSearch] = useState('');
  const [catFilter, setCatFilter] = useState('all');
  const [saving, setSaving] = useState(false);

  // Item form (null = closed)
  const [itemForm, setItemForm] = useState(null);
  const [editingId, setEditingId] = useState(null);
  const [itemError, setItemError] = useState('');

  // Recipe editor (null = closed)
  const [recipe, setRecipe] = useState(null);
  const [recipeError, setRecipeError] = useState('');

  // Categories
  const [newCat, setNewCat] = useState('');
  const [editCat, setEditCat] = useState(null);
  const [catError, setCatError] = useState('');

  async function load() {
    try {
      const d = await apiFetch('/api/menu-admin');
      setData(d);
      setError('');
    } catch (e) {
      setError(e.message);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const visible = useMemo(() => {
    if (!data) return [];
    return data.items.filter(
      (i) =>
        i.name.toLowerCase().includes(search.toLowerCase()) &&
        (catFilter === 'all' || i.categoryId === Number(catFilter))
    );
  }, [data, search, catFilter]);

  const unitOf = (id) => data.ingredients.find((g) => g.id === Number(id))?.unit || '';

  // ---------- Items ----------
  function openAdd() {
    if (data.categories.length === 0) {
      setError('Add a category first, then you can add items to it.');
      return;
    }
    setEditingId(null);
    setItemForm({ ...EMPTY_ITEM, categoryId: data.categories[0].id });
    setItemError('');
  }

  function openEdit(item) {
    setEditingId(item.id);
    setItemForm({
      name: item.name,
      price: item.price,
      categoryId: item.categoryId,
      imageUrl: item.imageUrl || '',
      active: item.active,
    });
    setItemError('');
  }

  async function saveItem(e) {
    e.preventDefault();
    setSaving(true);
    setItemError('');
    try {
      await apiFetch(
        editingId ? `/api/menu-admin/items/${editingId}` : '/api/menu-admin/items',
        {
          method: editingId ? 'PATCH' : 'POST',
          body: JSON.stringify({
            ...itemForm,
            price: Number(itemForm.price),
            categoryId: Number(itemForm.categoryId),
          }),
        }
      );
      setItemForm(null);
      await load();
    } catch (err) {
      setItemError(err.message);
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(item) {
    try {
      await apiFetch(`/api/menu-admin/items/${item.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          name: item.name,
          price: item.price,
          categoryId: item.categoryId,
          imageUrl: item.imageUrl || '',
          active: !item.active,
        }),
      });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  async function removeItem(item) {
    if (!window.confirm(`Delete "${item.name}"?`)) return;
    try {
      await apiFetch(`/api/menu-admin/items/${item.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setError(err.message);
    }
  }

  // ---------- Recipe ----------
  function openRecipe(item) {
    setRecipe({
      item,
      parts: item.recipes.map((r) => ({
        ingredientId: r.ingredientId,
        quantity: r.quantity,
      })),
    });
    setRecipeError('');
  }

  function updatePart(index, changes) {
    setRecipe({
      ...recipe,
      parts: recipe.parts.map((p, i) => (i === index ? { ...p, ...changes } : p)),
    });
  }

  function addPart() {
    setRecipe({ ...recipe, parts: [...recipe.parts, { ingredientId: '', quantity: '' }] });
  }

  function removePart(index) {
    setRecipe({ ...recipe, parts: recipe.parts.filter((_, i) => i !== index) });
  }

  async function saveRecipe(e) {
    e.preventDefault();
    setSaving(true);
    setRecipeError('');
    try {
      await apiFetch(`/api/menu-admin/items/${recipe.item.id}/recipe`, {
        method: 'PUT',
        body: JSON.stringify({
          parts: recipe.parts.map((p) => ({
            ingredientId: Number(p.ingredientId),
            quantity: Number(p.quantity),
          })),
        }),
      });
      setRecipe(null);
      await load();
    } catch (err) {
      setRecipeError(err.message);
    } finally {
      setSaving(false);
    }
  }

  // ---------- Categories ----------
  async function addCategory(e) {
    e.preventDefault();
    setCatError('');
    try {
      await apiFetch('/api/menu-admin/categories', {
        method: 'POST',
        body: JSON.stringify({ name: newCat }),
      });
      setNewCat('');
      await load();
    } catch (err) {
      setCatError(err.message);
    }
  }

  async function renameCategory(e) {
    e.preventDefault();
    setCatError('');
    try {
      await apiFetch(`/api/menu-admin/categories/${editCat.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ name: editCat.name }),
      });
      setEditCat(null);
      await load();
    } catch (err) {
      setCatError(err.message);
    }
  }

  async function removeCategory(c) {
    if (!window.confirm(`Delete category "${c.name}"?`)) return;
    setCatError('');
    try {
      await apiFetch(`/api/menu-admin/categories/${c.id}`, { method: 'DELETE' });
      await load();
    } catch (err) {
      setCatError(err.message);
    }
  }

  const chosen = recipe ? recipe.parts.map((p) => Number(p.ingredientId)) : [];

  return (
    <div className="flex h-screen flex-col bg-gray-50 text-gray-900 md:flex-row">
      <Sidebar />

      <main className="flex-1 overflow-y-auto p-6">
        <div className="flex items-start justify-between">
          <div>
            <h1 className="text-2xl font-bold">Menu</h1>
            <p className="text-sm text-gray-500">
              Manage menu items, prices, categories and recipes
            </p>
          </div>
          <div className="flex items-center gap-4">
            <button
              onClick={openAdd}
              disabled={!data}
              className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-50"
            >
              + Add Item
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
        {!data && !error && <p className="mt-6 text-sm text-gray-400">Loading...</p>}

        {data && (
          <div className="mt-6 grid gap-6 xl:grid-cols-[1fr_300px]">
            {/* Items */}
            <div className="rounded-xl bg-white p-4 shadow-sm">
              <div className="flex flex-wrap gap-3">
                <input
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Search menu items..."
                  className="min-w-[180px] flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600"
                />
                <select
                  value={catFilter}
                  onChange={(e) => setCatFilter(e.target.value)}
                  className="rounded-lg border border-gray-200 px-3 py-2 text-sm"
                >
                  <option value="all">All Categories</option>
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>

              <div className="mt-4 overflow-x-auto">
                <table className="w-full text-left text-sm">
                  <thead className="text-xs text-gray-400">
                    <tr>
                      <th className="py-2 pr-3">Item</th>
                      <th className="pr-3">Category</th>
                      <th className="pr-3">Price</th>
                      <th className="pr-3">Recipe</th>
                      <th className="pr-3">Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {visible.map((i) => (
                      <tr
                        key={i.id}
                        className={`border-t border-gray-100 ${i.active ? '' : 'opacity-60'}`}
                      >
                        <td className="py-3 pr-3 font-medium">{i.name}</td>
                        <td className="pr-3 text-gray-500">{i.category.name}</td>
                        <td className="pr-3">{ksh(i.price)}</td>
                        <td className="pr-3 text-gray-500">
                          {i.recipes.length === 0 ? (
                            <span className="text-gray-400">Ready-made</span>
                          ) : (
                            <span
                              title={i.recipes
                                .map((r) => `${r.ingredient.name}: ${r.quantity} ${r.ingredient.unit}`)
                                .join('\n')}
                            >
                              {i.recipes.length} ingredient{i.recipes.length > 1 ? 's' : ''}
                            </span>
                          )}
                        </td>
                        <td className="pr-3">
                          <span
                            className={`rounded-full px-2.5 py-1 text-xs font-medium ${
                              i.active
                                ? 'bg-green-50 text-green-700'
                                : 'bg-gray-100 text-gray-500'
                            }`}
                          >
                            {i.active ? 'Shown' : 'Hidden'}
                          </span>
                        </td>
                        <td className="whitespace-nowrap">
                          <button
                            onClick={() => openEdit(i)}
                            className="mr-3 text-xs font-semibold text-green-600 hover:underline"
                          >
                            Edit
                          </button>
                          <button
                            onClick={() => openRecipe(i)}
                            className="mr-3 text-xs font-semibold text-green-600 hover:underline"
                          >
                            Recipe
                          </button>
                          <button
                            onClick={() => toggleActive(i)}
                            className="mr-3 text-xs font-semibold text-gray-500 hover:underline"
                          >
                            {i.active ? 'Hide' : 'Show'}
                          </button>
                          <button
                            onClick={() => removeItem(i)}
                            className="text-xs font-semibold text-red-500 hover:underline"
                          >
                            Delete
                          </button>
                        </td>
                      </tr>
                    ))}
                    {visible.length === 0 && (
                      <tr>
                        <td colSpan="6" className="py-6 text-center text-gray-400">
                          No menu items found.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-xs text-gray-400">
                Showing {visible.length} of {data.items.length} items
              </p>
            </div>

            {/* Categories */}
            <div className="h-fit rounded-xl bg-white p-4 shadow-sm">
              <h3 className="font-semibold">Categories</h3>

              {catError && (
                <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">
                  {catError}
                </div>
              )}

              <ul className="mt-3 space-y-2 text-sm">
                {data.categories.map((c) => (
                  <li key={c.id}>
                    {editCat?.id === c.id ? (
                      <form onSubmit={renameCategory} className="flex gap-2">
                        <input
                          value={editCat.name}
                          onChange={(e) => setEditCat({ ...editCat, name: e.target.value })}
                          className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-1 text-sm outline-none focus:border-green-600"
                          autoFocus
                        />
                        <button type="submit" className="text-xs font-semibold text-green-600">
                          Save
                        </button>
                        <button
                          type="button"
                          onClick={() => setEditCat(null)}
                          className="text-xs text-gray-400"
                        >
                          Cancel
                        </button>
                      </form>
                    ) : (
                      <div className="flex items-center justify-between gap-2">
                        <span>
                          {c.name}{' '}
                          <span className="text-xs text-gray-400">({c._count.items})</span>
                        </span>
                        <span className="whitespace-nowrap">
                          <button
                            onClick={() => {
                              setCatError('');
                              setEditCat({ id: c.id, name: c.name });
                            }}
                            className="mr-2 text-xs font-semibold text-green-600 hover:underline"
                          >
                            Rename
                          </button>
                          <button
                            onClick={() => removeCategory(c)}
                            className="text-xs font-semibold text-red-500 hover:underline"
                          >
                            Delete
                          </button>
                        </span>
                      </div>
                    )}
                  </li>
                ))}
              </ul>

              <form onSubmit={addCategory} className="mt-4 flex gap-2">
                <input
                  value={newCat}
                  onChange={(e) => setNewCat(e.target.value)}
                  placeholder="New category"
                  className="min-w-0 flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:border-green-600"
                />
                <button
                  type="submit"
                  className="rounded-lg bg-green-600 px-3 py-2 text-sm font-semibold text-white hover:bg-green-700"
                >
                  Add
                </button>
              </form>
            </div>
          </div>
        )}
      </main>

      {/* Add / Edit item */}
      {itemForm && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={saveItem}
            className="max-h-[90vh] w-full max-w-md overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold">{editingId ? 'Edit Item' : 'Add Item'}</h2>

            {itemError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">
                {itemError}
              </div>
            )}

            <label className="mt-4 block text-sm font-medium">Name</label>
            <input
              className={inputCls}
              value={itemForm.name}
              onChange={(e) => setItemForm({ ...itemForm, name: e.target.value })}
              required
            />

            <div className="mt-3 grid grid-cols-2 gap-3">
              <div>
                <label className="block text-sm font-medium">Category</label>
                <select
                  className={inputCls}
                  value={itemForm.categoryId}
                  onChange={(e) => setItemForm({ ...itemForm, categoryId: e.target.value })}
                >
                  {data.categories.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label className="block text-sm font-medium">Price (Ksh)</label>
                <input
                  type="number"
                  min="1"
                  step="1"
                  className={inputCls}
                  value={itemForm.price}
                  onChange={(e) => setItemForm({ ...itemForm, price: e.target.value })}
                  required
                />
              </div>
            </div>

            <label className="mt-3 block text-sm font-medium">Photo link (optional)</label>
            <input
              className={inputCls}
              value={itemForm.imageUrl}
              onChange={(e) => setItemForm({ ...itemForm, imageUrl: e.target.value })}
              placeholder="https://..."
            />
            <p className="mt-1 text-xs text-gray-400">
              Paste a direct image link. Without one, the cashier sees the first letter.
            </p>

            <label className="mt-4 flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={itemForm.active}
                onChange={(e) => setItemForm({ ...itemForm, active: e.target.checked })}
              />
              Show on the cashier menu
            </label>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setItemForm(null)}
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

      {/* Recipe editor */}
      {recipe && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4">
          <form
            onSubmit={saveRecipe}
            className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl bg-white p-6 shadow-xl"
          >
            <h2 className="text-lg font-bold">Recipe: {recipe.item.name}</h2>
            <p className="mt-1 text-xs text-gray-500">
              Enter the amount used in ONE serving. Selling the item deducts these amounts from
              stock. Leave the list empty for ready-made items like bread.
            </p>

            {recipeError && (
              <div className="mt-3 rounded-lg bg-red-50 p-2 text-sm text-red-600">
                {recipeError}
              </div>
            )}

            <div className="mt-4">
              {recipe.parts.length === 0 && (
                <p className="text-sm text-gray-400">No ingredients yet.</p>
              )}
              {recipe.parts.map((p, i) => (
                <div key={i} className="mt-2 flex items-center gap-2">
                  <select
                    value={p.ingredientId}
                    onChange={(e) => updatePart(i, { ingredientId: e.target.value })}
                    className="min-w-0 flex-1 rounded-lg border border-gray-200 px-2 py-2 text-sm"
                  >
                    <option value="">Choose ingredient</option>
                    {data.ingredients
                      .filter((g) => g.id === Number(p.ingredientId) || !chosen.includes(g.id))
                      .map((g) => (
                        <option key={g.id} value={g.id}>
                          {g.name}
                        </option>
                      ))}
                  </select>
                  <input
                    type="number"
                    step="any"
                    min="0"
                    value={p.quantity}
                    onChange={(e) => updatePart(i, { quantity: e.target.value })}
                    placeholder="0.1"
                    className="w-20 rounded-lg border border-gray-200 px-2 py-2 text-sm outline-none focus:border-green-600"
                  />
                  <span className="w-9 text-xs text-gray-400">{unitOf(p.ingredientId)}</span>
                  <button
                    type="button"
                    onClick={() => removePart(i)}
                    className="text-gray-300 hover:text-red-500"
                    aria-label="Remove ingredient"
                  >
                    ✕
                  </button>
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={addPart}
              className="mt-3 text-sm font-semibold text-green-600 hover:underline"
            >
              + Add ingredient
            </button>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => setRecipe(null)}
                className="rounded-lg px-4 py-2 text-sm text-gray-500 hover:bg-gray-50"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={saving}
                className="rounded-lg bg-green-600 px-4 py-2 text-sm font-semibold text-white hover:bg-green-700 disabled:opacity-60"
              >
                {saving ? 'Saving...' : 'Save recipe'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}