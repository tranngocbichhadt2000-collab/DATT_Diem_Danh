import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { expect, it } from 'vitest';
import { admin, apiError, mockApi, renderApp, student } from './helpers.jsx';
// Loaded on demand by the app. Loading it here keeps that time out of the tests' waiting limit.
import '../src/pages/admin/HomePage.jsx';

const address = () => screen.getByTestId('address').textContent;

it('redirects a student away from /admin', async () => {
  mockApi({ 'GET /api/auth/me': { user: student } });
  renderApp('/admin');
  await waitFor(() => expect(address()).toBe('/student'));
});

it('gives students five destinations with check-in in the middle', async () => {
  mockApi({ 'GET /api/auth/me': { user: student } });
  renderApp('/student');
  const nav = await screen.findByRole('navigation', { name: 'Điều hướng chính' });
  const links = within(nav).getAllByRole('link');
  expect(links.map((link) => link.textContent)).toEqual([
    'Trang chủ',
    'Lịch học',
    'Điểm danh',
    'Lịch sử',
    'Tôi',
  ]);
  expect(links[0]).toHaveAttribute('aria-current', 'page');
});

it('logs out', async () => {
  let signedIn = true;
  mockApi({
    'GET /api/auth/me': () =>
      signedIn ? { user: admin } : apiError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập'),
    'POST /api/auth/logout': () => {
      signedIn = false;
      return { status: 204, body: null };
    },
  });
  renderApp('/admin');
  await userEvent.click(await screen.findByRole('button', { name: 'Đăng xuất' }));
  await waitFor(() => expect(address()).toBe('/login'));
});

it('offers a retry instead of the login page when the server is down', async () => {
  let up = false;
  mockApi({
    'GET /api/auth/me': () => {
      if (!up) throw new TypeError('Failed to fetch');
      return { user: student };
    },
  });
  renderApp('/student');
  const retry = await screen.findByRole('button', { name: 'Thử lại' });
  up = true;
  await userEvent.click(retry);
  expect(await screen.findByRole('navigation', { name: 'Điều hướng chính' })).toBeVisible();
});
