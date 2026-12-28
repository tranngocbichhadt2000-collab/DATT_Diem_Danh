import { render } from '@testing-library/react';
import { StrictMode } from 'react';
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router';
import { vi } from 'vitest';
import { App } from '../src/App.jsx';

export const student = {
  id: 's1',
  code: 'SV001',
  fullName: 'Trần Minh Anh',
  email: 'sv001@demo.edu.vn',
  role: 'student',
  adminClass: 'CNTT-K68A',
  active: true,
  mustChangePassword: false,
};
export const lecturer = { ...student, id: 'l1', code: 'GV001', role: 'lecturer' };
export const admin = { ...student, id: 'a1', code: 'ADMIN', role: 'admin' };

export const apiError = (status, code, message, details) => ({
  status,
  body: { error: { code, message, details } },
});

// Replaces the network. Handlers are keyed "METHOD /api/path" (query string ignored) and return
// a body, or { status, body }. Unknown addresses answer with empty lists.
export function mockApi(handlers = {}) {
  const calls = [];
  const fetchMock = vi.fn(async (url, options = {}) => {
    const { pathname, searchParams } = new URL(url, 'http://localhost');
    const method = options.method ?? 'GET';
    const body = typeof options.body === 'string' ? JSON.parse(options.body) : options.body;
    calls.push({ method, path: pathname, query: Object.fromEntries(searchParams), body });
    const handler = handlers[`${method} ${pathname}`];
    const result = typeof handler === 'function' ? await handler({ body, searchParams }) : handler;
    const { status, body: payload } =
      result && typeof result.status === 'number' && 'body' in result
        ? result
        : { status: 200, body: result ?? { items: [], total: 0, unread: 0, classes: [] } };
    return new Response(status === 204 ? null : JSON.stringify(payload), {
      status,
      headers: { 'Content-Type': 'application/json' },
    });
  });
  vi.stubGlobal('fetch', fetchMock);
  return {
    calls,
    sent: (method, path) => calls.filter((c) => c.method === method && c.path === path),
  };
}

function Address() {
  const { pathname, search } = useLocation();
  return <output data-testid="address">{pathname + search}</output>;
}

export function renderApp(path = '/') {
  const element = (
    <>
      <App />
      <Address />
    </>
  );
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] });
  return render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
}
