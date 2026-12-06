// REST API Client with Session Cookies & CSRF Token Handling
import { navigate } from '../router.js';
import { showToast } from './ui.js';

export function getApiBase() {
  const meta = document.querySelector('meta[name="api-base"]')?.getAttribute('content');
  if (meta && meta.trim()) return meta.trim().replace(/\/+$/, '');
  if (window.API_BASE_URL) return String(window.API_BASE_URL).replace(/\/+$/, '');
  return '';
}

export const sessionState = {
  checked: false,
  authenticated: false,
  admin: null,
  csrfToken: null,
};

async function ensureCsrf() {
  if (sessionState.csrfToken) return sessionState.csrfToken;
  const res = await fetch(`${getApiBase()}/api/auth/csrf`, { credentials: 'include' });
  const data = await res.json();
  sessionState.csrfToken = data.csrf_token;
  return sessionState.csrfToken;
}

export async function apiRequest(path, options = {}) {
  const method = (options.method || 'GET').toUpperCase();
  const headers = new Headers(options.headers || {});
  const isFormData = options.body instanceof FormData;

  if (!isFormData && options.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(method) && !path.startsWith('/api/portal/') && path !== '/api/auth/login') {
    const token = await ensureCsrf();
    if (token) headers.set('X-CSRF-Token', token);
  }

  const res = await fetch(`${getApiBase()}${path}`, {
    ...options,
    method,
    headers,
    credentials: 'include',
    body: isFormData || options.body === undefined || typeof options.body === 'string'
      ? options.body
      : JSON.stringify(options.body),
  });

  const contentType = res.headers.get('Content-Type') || '';
  const data = contentType.includes('application/json') ? await res.json() : await res.text();

  if (!res.ok) {
    const errMsg = (data && data.error) || `Request failed (${res.status})`;
    const err = new Error(errMsg);
    err.status = res.status;
    err.code = data?.code;
    err.data = data;

    if (res.status === 401 && !options.skipAuthRedirect && window.location.pathname.startsWith('/admin') && window.location.pathname !== '/admin/login') {
      sessionState.authenticated = false;
      sessionState.admin = null;
      showToast('Admin authentication required. Please sign in.', 'warning');
      navigate('/admin/login', { replace: true });
    }
    throw err;
  }

  return data;
}

export async function refreshAdminSession() {
  const data = await apiRequest('/api/auth/me', { skipAuthRedirect: true });
  sessionState.checked = true;
  sessionState.authenticated = Boolean(data.authenticated);
  sessionState.admin = data.admin || null;
  sessionState.csrfToken = data.csrf_token || sessionState.csrfToken;
  return sessionState;
}

export async function requireAdminSession() {
  const st = await refreshAdminSession();
  if (!st.authenticated) {
    showToast('Please sign in to access the Admin Portal.', 'warning');
    navigate('/admin/login', { replace: true });
    return null;
  }
  return st.admin;
}

export const api = {
  auth: {
    me: () => refreshAdminSession(),
    login: async (payload) => {
      const data = await apiRequest('/api/auth/login', { method: 'POST', body: payload, skipAuthRedirect: true });
      sessionState.checked = true;
      sessionState.authenticated = true;
      sessionState.admin = data.admin;
      sessionState.csrfToken = data.csrf_token;
      return data;
    },
    logout: async () => {
      const data = await apiRequest('/api/auth/logout', { method: 'POST', skipAuthRedirect: true });
      sessionState.authenticated = false;
      sessionState.admin = null;
      sessionState.csrfToken = data.csrf_token;
      return data;
    },
    changePassword: (payload) => apiRequest('/api/auth/change-password', { method: 'POST', body: payload }),
  },
  portal: {
    identify: (token) => apiRequest('/api/portal/identify', { method: 'POST', body: { token }, skipAuthRedirect: true }),
    verifyPin: (pin) => apiRequest('/api/portal/verify-pin', { method: 'POST', body: { pin }, skipAuthRedirect: true }),
    getStudent: () => apiRequest('/api/portal/student', { skipAuthRedirect: true }),
    getAnnouncements: () => apiRequest('/api/portal/announcements', { skipAuthRedirect: true }),
  },
  students: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return apiRequest(`/api/students/?${qs.toString()}`);
    },
    get: (id) => apiRequest(`/api/students/${encodeURIComponent(id)}`),
    create: (payload) => apiRequest('/api/students/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/students/${encodeURIComponent(id)}`, { method: 'PUT', body: payload }),
    delete: (id, status = 'Inactive') => apiRequest(`/api/students/${encodeURIComponent(id)}?status=${encodeURIComponent(status)}`, { method: 'DELETE' }),
    uploadPhoto: (id, file) => {
      const fd = new FormData();
      fd.append('photo', file);
      return apiRequest(`/api/students/${encodeURIComponent(id)}/photo`, { method: 'POST', body: fd });
    },
  },
  qr: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return apiRequest(`/api/qr/?${qs.toString()}`);
    },
    generate: (studentId) => apiRequest(`/api/qr/generate/${studentId}`, { method: 'POST' }),
    regenerate: (studentId) => apiRequest(`/api/qr/regenerate/${studentId}`, { method: 'POST' }),
    revoke: (qrId) => apiRequest(`/api/qr/revoke/${qrId}`, { method: 'POST' }),
    batch: () => apiRequest('/api/qr/batch', { method: 'POST' }),
  },
  subjects: {
    list: () => apiRequest('/api/subjects/'),
    create: (payload) => apiRequest('/api/subjects/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/subjects/${id}`, { method: 'PUT', body: payload }),
  },
  attendance: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return apiRequest(`/api/attendance/?${qs.toString()}`);
    },
    scan: (payload) => apiRequest('/api/attendance/scan', { method: 'POST', body: payload }),
    mark: (payload) => apiRequest('/api/attendance/mark', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/attendance/${id}`, { method: 'PUT', body: payload }),
  },
  marks: {
    list: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return apiRequest(`/api/marks/?${qs.toString()}`);
    },
    save: (payload) => apiRequest('/api/marks/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/marks/${id}`, { method: 'PUT', body: payload }),
  },
  assignments: {
    list: () => apiRequest('/api/assignments/'),
    create: (payload) => apiRequest('/api/assignments/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/assignments/${id}`, { method: 'PUT', body: payload }),
    deactivate: (id) => apiRequest(`/api/assignments/${id}`, { method: 'DELETE' }),
    updateRecord: (assignmentId, payload) => apiRequest(`/api/assignments/${assignmentId}/records`, { method: 'POST', body: payload }),
  },
  announcements: {
    list: () => apiRequest('/api/announcements/'),
    create: (payload) => apiRequest('/api/announcements/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/announcements/${id}`, { method: 'PUT', body: payload }),
    deactivate: (id, mode = 'archive') => apiRequest(`/api/announcements/${id}?mode=${encodeURIComponent(mode)}`, { method: 'DELETE' }),
  },
  admin: {
    dashboard: () => apiRequest('/api/admin/dashboard'),
    notifications: () => apiRequest('/api/admin/notifications'),
  },
  school: {
    config: () => apiRequest('/api/school/config'),
  },
  examinations: {
    list: () => apiRequest('/api/examinations/'),
    create: (payload) => apiRequest('/api/examinations/', { method: 'POST', body: payload }),
    update: (id, payload) => apiRequest(`/api/examinations/${id}`, { method: 'PUT', body: payload }),
  },
  reports: {
    get: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return apiRequest(`/api/reports/?${qs.toString()}`);
    },
    exportUrl: (params = {}) => {
      const qs = new URLSearchParams(Object.entries(params).filter(([, v]) => v !== undefined && v !== null && v !== ''));
      return `${getApiBase()}/api/reports/export?${qs.toString()}`;
    },
  },
  settings: {
    get: () => apiRequest('/api/settings/'),
    update: (payload) => apiRequest('/api/settings/', { method: 'PUT', body: payload }),
  },
};
