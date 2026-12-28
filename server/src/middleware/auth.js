import { randomUUID } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { AppError } from '../lib/errors.js';
import { User } from '../models/User.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const LOGIN_DAYS = 30;

const cookieOptions = (req, days) => ({
  httpOnly: true,
  sameSite: 'lax',
  secure: req.secure,
  path: '/',
  ...(days && { maxAge: days * DAY_MS }),
});

export function setLoginCookie(req, res, user, { jwtSecret }) {
  const token = jwt.sign({ sub: String(user._id), v: user.tokenVersion }, jwtSecret, {
    expiresIn: `${LOGIN_DAYS}d`,
  });
  res.cookie('auth', token, cookieOptions(req, LOGIN_DAYS));
}

export const clearLoginCookie = (req, res) => res.clearCookie('auth', cookieOptions(req));

// Identifies the browser, so one device cannot check in several students for the same class.
export function deviceCookie(req, res, next) {
  req.deviceId = req.cookies.deviceId;
  if (!/^[0-9a-f-]{36}$/.test(req.deviceId ?? '')) {
    req.deviceId = randomUUID();
    res.cookie('deviceId', req.deviceId, cookieOptions(req, 365));
  }
  next();
}

export const requireAuth =
  ({ config }) =>
  async (req, res, next) => {
    let payload;
    try {
      payload = jwt.verify(req.cookies.auth ?? '', config.jwtSecret);
    } catch {
      throw new AppError(401, 'UNAUTHENTICATED', 'Bạn cần đăng nhập');
    }
    const user = await User.findById(payload.sub);
    if (!user?.active || user.tokenVersion !== payload.v) {
      throw new AppError(401, 'UNAUTHENTICATED', 'Phiên đăng nhập đã hết hiệu lực');
    }
    req.user = user;
    next();
  };

export function requireOwnPassword(req, res, next) {
  next(
    req.user.mustChangePassword
      ? new AppError(403, 'PASSWORD_CHANGE_REQUIRED', 'Bạn cần đổi mật khẩu trước khi tiếp tục')
      : undefined,
  );
}

export const requireRole =
  (...roles) =>
  (req, res, next) =>
    next(
      roles.includes(req.user.role)
        ? undefined
        : new AppError(403, 'FORBIDDEN', 'Bạn không có quyền thực hiện thao tác này'),
    );
