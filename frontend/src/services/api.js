const getApiBase = () => {
  if (import.meta.env.VITE_API_URL) {
    return import.meta.env.VITE_API_URL;
  }
  if (typeof window !== 'undefined' && (window.location.port === '3000' || window.location.port === '5173')) {
    return 'http://localhost:5000/api/dashboard';
  }
  return '/api/dashboard';
};

const API_BASE = getApiBase();
const AUTH_BASE = API_BASE.replace(/\/dashboard\/?$/, '/auth');

export const ADMIN_SESSION_KEY = 'gymcentric_admin_session';
export const OWNER_SESSION_KEY = 'gymcentric_owner_session';

export function getActiveAuthToken() {
  if (typeof window === 'undefined') return '';
  const isAdmin = window.location.pathname.toLowerCase().startsWith('/admin');
  const storageKey = isAdmin ? ADMIN_SESSION_KEY : OWNER_SESSION_KEY;
  try {
    const raw = localStorage.getItem(storageKey);
    const parsed = raw ? JSON.parse(raw) : null;
    return parsed?.token || '';
  } catch {
    return '';
  }
}

async function fetchJsonWithRetry(url, options = {}, { timeoutMs = 25000, retries = 2 } = {}) {
  const externalSignal = options.signal;
  let lastError = null;

  for (let attempt = 0; attempt <= retries; attempt += 1) {
    if (externalSignal?.aborted) {
      throw new DOMException('Aborted', 'AbortError');
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const onExternalAbort = () => controller.abort();
    if (externalSignal) {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }

    try {
      const res = await fetch(url, {
        cache: 'no-store',
        ...options,
        signal: controller.signal
      });
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }

      const rawText = await res.text();
      let data = {};
      try {
        data = rawText ? JSON.parse(rawText) : {};
      } catch {
        data = {};
      }

      if ((res.status === 502 || res.status === 503 || res.status === 504) && attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }

      return { res, data };
    } catch (err) {
      clearTimeout(timer);
      if (externalSignal) {
        externalSignal.removeEventListener('abort', onExternalAbort);
      }
      if (externalSignal?.aborted) {
        throw err;
      }

      const msg = String(err?.message || '').toLowerCase();
      const isTransient =
        err?.name === 'AbortError' ||
        msg.includes('load failed') ||
        msg.includes('failed to fetch') ||
        msg.includes('network');

      lastError = err;
      if (isTransient && attempt < retries) {
        await new Promise((r) => setTimeout(r, 600 * (attempt + 1)));
        continue;
      }

      if (isTransient) {
        throw new Error('Could not reach server cleanly (network delay). Please check internet and tap again.');
      }
      throw err;
    }
  }

  throw lastError || new Error('Network request failed. Please try again.');
}

async function request(path, options = {}, tokenOverride) {
  const token = tokenOverride !== undefined ? tokenOverride : getActiveAuthToken();
  const headers = {
    'Content-Type': 'application/json',
    ...(token ? { Authorization: `Bearer ${token}` } : {}),
    ...(options.headers || {})
  };

  const { res, data } = await fetchJsonWithRetry(`${API_BASE}${path}`, {
    ...options,
    headers
  });
  if (!res.ok || !data.success) {
    const err = new Error(data.message || `API request failed (${res.status})`);
    err.status = res.status;
    throw err;
  }
  return data;
}

export async function apiAdminLogin(password) {
  const res = await fetch(`${AUTH_BASE}/admin-login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ password })
  });
  const data = await res.json();
  if (!res.ok || !data.success) {
    const err = new Error(data.message || 'Incorrect Super Admin password');
    err.status = res.status;
    err.locked = Boolean(data.locked);
    err.retryAfterSeconds = Number(data.retryAfterSeconds || 0);
    err.attemptsRemaining = data.attemptsRemaining;
    throw err;
  }
  return data;
}

export async function apiVerifyAdminToken(token) {
  const res = await fetch(`${AUTH_BASE}/admin-verify`, {
    headers: { Authorization: `Bearer ${token}` }
  });
  if (!res.ok) return false;
  const data = await res.json();
  return Boolean(data?.success);
}

export const fetchBootstrap = (tokenOverride) => request('/bootstrap', {}, tokenOverride);

export const apiCreateGym = (payload) =>
  request('/superadmin/gyms', { method: 'POST', body: JSON.stringify(payload) });

export const apiToggleGymStatus = (gymId) =>
  request(`/superadmin/gyms/${gymId}/status`, { method: 'PATCH' });

export const apiDeleteGym = (gymId) =>
  request(`/superadmin/gyms/${gymId}`, { method: 'DELETE' });

export const apiUpdateGymPlan = (gymId, payload) =>
  request(`/superadmin/gyms/${gymId}/plan`, { method: 'PUT', body: JSON.stringify(payload) });

export const apiRecordSaasPayment = (payload) =>
  request('/superadmin/payments', { method: 'POST', body: JSON.stringify(payload) });

export const apiDeleteSaasPayment = (paymentId) =>
  request(`/superadmin/payments/${paymentId}`, { method: 'DELETE' });

export const apiUpdatePlatformSettings = (payload) =>
  request('/superadmin/settings', { method: 'PUT', body: JSON.stringify(payload) });

export const apiCreateMember = (gymId, payload) =>
  request(`/gyms/${gymId}/members`, { method: 'POST', body: JSON.stringify(payload) });

export const apiUpdateMember = (gymId, memberId, payload) =>
  request(`/gyms/${gymId}/members/${memberId}`, { method: 'PUT', body: JSON.stringify(payload) });

export const apiGetAuditLogs = (gymId) =>
  request(`/gyms/${gymId}/audit-logs`);

export const apiSendReceiptEmail = (gymId, payload) =>
  request(`/gyms/${gymId}/send-receipt-email`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const apiToggleMemberStatus = (gymId, memberId) =>
  request(`/gyms/${gymId}/members/${memberId}/status`, { method: 'PATCH' });

export const apiDeleteMember = (gymId, memberId) =>
  request(`/gyms/${gymId}/members/${memberId}`, { method: 'DELETE' });

export const apiCreateGymPlan = (gymId, payload) =>
  request(`/gyms/${gymId}/plans`, { method: 'POST', body: JSON.stringify(payload) });

export const apiDeleteGymPlan = (gymId, planId) =>
  request(`/gyms/${gymId}/plans/${planId}`, { method: 'DELETE' });

export const apiRecordMemberPayment = (gymId, payload) =>
  request(`/gyms/${gymId}/payments`, { method: 'POST', body: JSON.stringify(payload) });

export const apiMarkMemberReminderSent = (gymId, memberId, milestone) =>
  request(`/gyms/${gymId}/members/${memberId}/reminder`, {
    method: 'PATCH',
    body: JSON.stringify({ milestone })
  });

export const apiGetImageKitAuth = (gymId) =>
  request(`/gyms/${gymId}/imagekit-auth`);

export const apiMemberCheckIn = (gymId, payload) =>
  request(`/gyms/${gymId}/check-in`, {
    method: 'POST',
    body: JSON.stringify(payload)
  });

export const apiGetGymAttendance = (gymId, dateKey = '') =>
  request(`/gyms/${gymId}/attendance${dateKey ? `?date=${encodeURIComponent(dateKey)}` : ''}`);

export const apiManualCheckOutAttendance = (gymId, attendanceId, customTime = '') =>
  request(`/gyms/${gymId}/attendance/${attendanceId}/check-out`, {
    method: 'PATCH',
    body: JSON.stringify({ customTime })
  });

export const apiDeleteGymAttendance = (gymId, attendanceId, whatsappConfirmed = true) =>
  request(`/gyms/${gymId}/attendance/${attendanceId}`, {
    method: 'DELETE',
    body: JSON.stringify({ whatsappConfirmed })
  });

export const apiRegenerateAttendanceQr = (gymId) =>
  request(`/gyms/${gymId}/attendance/qr-regenerate`, {
    method: 'POST'
  });

/**
 * Download the current calendar-month (or specific date YYYY-MM-DD) Attendance History PDF for owner offline records.
 */
/**
 * Validate that a download response actually returned a PDF payload rather than
 * an HTML/JSON fallback error page, and normalize the filename with `.pdf`.
 */
async function extractValidatedPdfBlob(res, fallbackFileName = 'document.pdf') {
  const contentType = (res.headers.get('content-type') || '').toLowerCase();
  if (!contentType.includes('application/pdf')) {
    throw new Error('Server did not return a valid PDF document. Please refresh or redeploy the app.');
  }
  const contentDisposition = res.headers.get('content-disposition') || '';
  const match = contentDisposition.match(/filename="?([^";\n]+)"?/i);
  const rawName = (match?.[1] || fallbackFileName).trim();
  const fileName = rawName.toLowerCase().endsWith('.pdf') ? rawName : `${rawName}.pdf`;
  const buffer = await res.arrayBuffer();
  const headerBytes = new Uint8Array(buffer.slice(0, 4));
  const signature = String.fromCharCode(...headerBytes);
  if (signature !== '%PDF') {
    throw new Error('Downloaded file was not a valid PDF binary.');
  }
  return {
    blob: new Blob([buffer], { type: 'application/pdf' }),
    fileName
  };
}

export async function downloadMonthlyAttendancePdf(gymId, dateKey = '') {
  const token = getActiveAuthToken();
  const qs = dateKey ? `?date=${encodeURIComponent(dateKey)}` : '';
  const res = await fetch(`${API_BASE}/gyms/${gymId}/attendance/pdf${qs}`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `Attendance PDF download failed (${res.status})`);
  }
  const { blob, fileName } = await extractValidatedPdfBlob(
    res,
    `attendance-${dateKey || 'month'}.pdf`
  );
  return {
    blobUrl: URL.createObjectURL(blob),
    fileName
  };
}

export async function downloadFeeLedgerPdf(gymId) {
  const token = getActiveAuthToken();
  const res = await fetch(`${API_BASE}/gyms/${gymId}/ledger/pdf`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `Fee Ledger PDF download failed (${res.status})`);
  }
  const { blob, fileName } = await extractValidatedPdfBlob(res, 'fee-ledger.pdf');
  return {
    blobUrl: URL.createObjectURL(blob),
    fileName
  };
}

export async function apiGetPublicAttendanceGymInfo(gymId, token, identifier = '') {
  const idQs = identifier ? `&identifier=${encodeURIComponent(identifier)}` : '';
  const { res, data } = await fetchJsonWithRetry(
    `${API_BASE}/public/attendance/gym-info?gymId=${encodeURIComponent(gymId)}&token=${encodeURIComponent(token)}${idQs}`
  );
  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Invalid attendance QR code');
  }
  return data;
}

export async function apiGetPublicMemberAttendanceStatus(gymId, token, identifier, { signal } = {}) {
  try {
    const { res, data } = await fetchJsonWithRetry(
      `${API_BASE}/public/attendance/member-status?gymId=${encodeURIComponent(gymId)}&token=${encodeURIComponent(token)}&identifier=${encodeURIComponent(identifier)}`,
      { signal },
      { timeoutMs: 8000, retries: 0 }
    );
    if (!res.ok || !data.success) return { found: false };
    return data;
  } catch {
    return { found: false };
  }
}

export async function apiPublicMobileCheckIn(payload) {
  const { res, data } = await fetchJsonWithRetry(
    `${API_BASE}/public/attendance/check-in`,
    {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(payload)
    },
    { timeoutMs: 25000, retries: 2 }
  );
  if (!res.ok || !data.success) {
    throw new Error(data.message || 'Attendance check-in failed');
  }
  return data;
}

/**
 * Download a PDF receipt for an existing payment record.
 * Returns a Blob URL that can be used to trigger a download.
 */
export async function downloadReceiptPdf(gymId, paymentId) {
  const token = getActiveAuthToken();
  const res = await fetch(`${API_BASE}/gyms/${gymId}/payments/${paymentId}/receipt-pdf`, {
    headers: {
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    }
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `PDF download failed (${res.status})`);
  }
  const { blob } = await extractValidatedPdfBlob(res, 'Receipt.pdf');
  return URL.createObjectURL(blob);
}

/**
 * Fetch a PDF receipt Blob from receipt data (for download or mobile Web Share).
 */
export async function fetchReceiptPdfBlob(gymId, receiptData) {
  const token = getActiveAuthToken();
  const res = await fetch(`${API_BASE}/gyms/${gymId}/receipt-pdf`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(token ? { Authorization: `Bearer ${token}` } : {})
    },
    body: JSON.stringify(receiptData)
  });
  if (!res.ok) {
    const errData = await res.json().catch(() => ({}));
    throw new Error(errData.message || `PDF generation failed (${res.status})`);
  }
  const { blob } = await extractValidatedPdfBlob(res, 'Receipt.pdf');
  return blob;
}

/**
 * Generate a PDF receipt from receipt data (for frontend-only / preview flows).
 * Returns a Blob URL that can be used to trigger a download.
 */
export async function generateReceiptPdfFromData(gymId, receiptData) {
  const blob = await fetchReceiptPdfBlob(gymId, receiptData);
  return URL.createObjectURL(blob);
}

export async function uploadMemberPhoto(gymId, compressed) {
  try {
    const auth = await apiGetImageKitAuth(gymId);
    if (!auth?.configured) {
      return { photoUrl: compressed.dataUrl, photoFileId: '', mode: 'INLINE_COMPRESSED' };
    }

    const form = new FormData();
    form.append('file', compressed.blob, compressed.fileName);
    form.append('fileName', compressed.fileName);
    form.append('folder', '/gymcentric/members');
    form.append('useUniqueFileName', 'true');
    form.append('publicKey', auth.publicKey);
    form.append('signature', auth.signature);
    form.append('expire', String(auth.expire));
    form.append('token', auth.token);

    const res = await fetch('https://upload.imagekit.io/api/v1/files/upload', {
      method: 'POST',
      body: form
    });
    const data = await res.json();
    if (!res.ok || !data?.url) {
      throw new Error(data?.message || 'ImageKit upload failed');
    }

    return {
      photoUrl: data.url,
      photoFileId: data.fileId || '',
      mode: 'IMAGEKIT'
    };
  } catch (err) {
    console.warn('[Photo Upload Fallback]:', err.message);
    return { photoUrl: compressed.dataUrl, photoFileId: '', mode: 'INLINE_COMPRESSED' };
  }
}
