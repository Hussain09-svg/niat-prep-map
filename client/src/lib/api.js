const TOKEN_KEY = 'prepmap_auth_token';
const RATER_STORAGE_KEY = 'prepmap_rater_key';

const DEFAULT_PROD_API = 'https://niat-prep-map.onrender.com';

export function getApiBase() {
  const envUrl = (import.meta.env.VITE_API_URL || '').trim().replace(/\/+$/, '');
  if (envUrl) return envUrl;
  if (typeof window !== 'undefined') {
    const host = window.location.hostname;
    if (host === '127.0.0.1' || host === 'localhost') {
      return '';
    }
  }
  return import.meta.env.PROD ? DEFAULT_PROD_API : '';
}

export function resolveMediaUrl(url) {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${getApiBase()}${url}`;
}

export function getStoredToken() {
  return localStorage.getItem(TOKEN_KEY) || '';
}

export function setStoredToken(token) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export function getRaterKey() {
  let key = localStorage.getItem(RATER_STORAGE_KEY);
  if (!key) {
    key = `guest-${Math.random().toString(36).slice(2)}-${Date.now()}`;
    localStorage.setItem(RATER_STORAGE_KEY, key);
  }
  return key;
}

export async function apiRequest(path, options = {}) {
  const token = getStoredToken();
  const isFormData = options.body instanceof FormData;
  const base = getApiBase();
  const url = path.startsWith('http') ? path : `${base}${path}`;

  const headers = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {}),
  };

  const res = await fetch(url, {
    ...options,
    headers,
    body: isFormData
      ? options.body
      : options.body && typeof options.body !== 'string'
        ? JSON.stringify(options.body)
        : options.body,
  });

  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    if (typeof window !== 'undefined' && path.startsWith('/api/admin') && (res.status === 401 || res.status === 403)) {
      window.dispatchEvent(
        new CustomEvent('prepmap:admin-auth-error', {
          detail: { status: res.status, error: data.error || 'Admin authentication required.' },
        })
      );
    }
    const err = new Error(data.error || `Request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}
