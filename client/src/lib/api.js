export class ApiError extends Error {
  constructor(status, { code, message, details } = {}) {
    super(message ?? 'Hệ thống gặp lỗi, vui lòng thử lại');
    this.status = status;
    this.code = code ?? 'UNKNOWN';
    this.details = details;
  }
}

async function send(method, path, body) {
  const isForm = body instanceof FormData;
  let response;
  try {
    response = await fetch(`/api${path}`, {
      method,
      ...(body !== undefined && {
        body: isForm ? body : JSON.stringify(body),
        ...(!isForm && { headers: { 'Content-Type': 'application/json' } }),
      }),
    });
  } catch {
    throw new ApiError(0, { code: 'NETWORK', message: 'Không có kết nối tới máy chủ' });
  }
  const payload = response.status === 204 ? null : await response.json().catch(() => null);
  if (!response.ok) throw new ApiError(response.status, payload?.error);
  return payload;
}

export const api = {
  get: (path) => send('GET', path),
  post: (path, body) => send('POST', path, body),
  put: (path, body) => send('PUT', path, body),
  patch: (path, body) => send('PATCH', path, body),
  delete: (path) => send('DELETE', path),
  upload(path, file) {
    const form = new FormData();
    form.append('file', file);
    return send('POST', path, form);
  },
};

// Builds "?a=1&b=2", leaving out empty values.
export function query(params) {
  const entries = Object.entries(params).filter(([, value]) => value !== '' && value != null);
  return entries.length ? `?${new URLSearchParams(entries)}` : '';
}
