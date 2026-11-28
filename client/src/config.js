// The server address. Set VITE_API_URL in client/.env when the server is somewhere else.
export const API_URL = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/+$/, '');