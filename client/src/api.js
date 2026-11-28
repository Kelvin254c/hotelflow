import { API_URL } from './config';

export async function apiFetch(path, options = {}) {
  const token = localStorage.getItem('token');

  let res;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error('Cannot reach the server. Check your connection and try again.');
  }

  // Token expired or the account was deactivated: back to the login page
  if (res.status === 401 && token) {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    window.location.href = '/login';
    throw new Error('Your session has ended. Please log in again.');
  }

  let data = null;
  try {
    data = await res.json();
  } catch {
    // the reply was not JSON
  }

  if (!res.ok) throw new Error((data && data.error) || `Request failed (${res.status})`);
  if (data === null) {
    throw new Error('The server sent an unexpected reply. Check the server terminal.');
  }
  return data;
}