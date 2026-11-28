import { useState } from 'react';
import { NavLink } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';

export default function Sidebar() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);

  const links = [
    { to: '/cashier', label: 'Dashboard' },
    { to: '/orders', label: 'Orders' },
  ];
  if (user.role === 'MANAGER') {
    links.push({ to: '/menu', label: 'Menu' });
    links.push({ to: '/inventory', label: 'Inventory' });
    links.push({ to: '/manager', label: 'Reports' });
    links.push({ to: '/users', label: 'Users' });
  }
  links.push({ to: '/settings', label: 'Settings' });

  const linkClass = ({ isActive }) =>
    `rounded-lg px-3 py-2 text-sm font-medium ${
      isActive ? 'bg-green-50 font-semibold text-green-700' : 'text-gray-500 hover:bg-gray-50'
    }`;

  const brand = (
    <div className="flex items-center gap-2 px-2 py-2">
      <div className="h-4 w-4 rotate-45 rounded-sm bg-green-600" />
      <span className="text-lg font-bold">Hotelflow</span>
    </div>
  );

  return (
    <>
      {/* Phone and tablet: top bar with a menu button */}
      <div className="no-print flex shrink-0 items-center justify-between border-b border-gray-100 bg-white px-4 py-2 md:hidden">
        {brand}
        <button
          onClick={() => setOpen(true)}
          className="rounded-lg border border-gray-200 px-3 py-1.5 text-sm font-medium"
        >
          Menu
        </button>
      </div>

      {open && (
        <div className="no-print fixed inset-0 z-50 md:hidden">
          <div className="absolute inset-0 bg-black/40" onClick={() => setOpen(false)} />
          <aside className="absolute left-0 top-0 flex h-full w-64 flex-col bg-white p-4 shadow-xl">
            {brand}
            <nav className="mt-6 flex flex-1 flex-col gap-1">
              {links.map((l) => (
                <NavLink key={l.to} to={l.to} onClick={() => setOpen(false)} className={linkClass}>
                  {l.label}
                </NavLink>
              ))}
            </nav>
            <button
              onClick={logout}
              className="rounded-lg px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50"
            >
              Log out
            </button>
          </aside>
        </div>
      )}

      {/* Desktop sidebar */}
      <aside className="no-print hidden w-52 shrink-0 flex-col border-r border-gray-100 bg-white p-4 md:flex">
        {brand}
        <nav className="mt-6 flex flex-1 flex-col gap-1">
          {links.map((l) => (
            <NavLink key={l.to} to={l.to} className={linkClass}>
              {l.label}
            </NavLink>
          ))}
        </nav>
        <button
          onClick={logout}
          className="rounded-lg px-3 py-2 text-left text-sm text-gray-500 hover:bg-gray-50"
        >
          Log out
        </button>
      </aside>
    </>
  );
}