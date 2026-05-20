const BASE = import.meta.env.VITE_API_URL ?? 'http://localhost:3000';

export const api = {
  get: (url: string) => fetch(BASE + url).then(r => r.json()),
  post: (url: string, data?: unknown) =>
    fetch(BASE + url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(r => r.json()),
  put: (url: string, data?: unknown) =>
    fetch(BASE + url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    }).then(r => r.json()),
  delete: (url: string) =>
    fetch(BASE + url, { method: 'DELETE' }).then(r => r.json()),
};
