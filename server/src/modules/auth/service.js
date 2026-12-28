import bcrypt from 'bcryptjs';
import { AppError } from '../../lib/errors.js';
import { User } from '../../models/User.js';

const HASH_ROUNDS = 10;
// Compared against when the account does not exist, so both failures take the same time.
const DUMMY_HASH = bcrypt.hashSync('no such account', HASH_ROUNDS);

export const hashPassword = (password) => bcrypt.hash(password, HASH_ROUNDS);

// Random first passwords cannot be guessed from a list, so a cheaper hash is enough, and a file of
// 300 accounts imports in seconds.
export const hashRandomPassword = (password) => bcrypt.hash(password, 8);

export async function login({ identifier, password }, limiter, now) {
  const name = identifier.toLowerCase();
  const user = await User.findOne({ $or: [{ code: name.toUpperCase() }, { email: name }] });
  const key = user ? String(user._id) : name;
  if (!limiter.attempt(key, now)) {
    throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Sai quá nhiều lần, hãy thử lại sau 15 phút');
  }
  const matches = await bcrypt.compare(password, user?.passwordHash ?? DUMMY_HASH);
  if (!user || !matches) {
    throw new AppError(401, 'INVALID_CREDENTIALS', 'Mã số, email hoặc mật khẩu không đúng');
  }
  limiter.clear(key);
  if (!user.active) {
    throw new AppError(403, 'ACCOUNT_DISABLED', 'Tài khoản đã bị khóa, hãy liên hệ thư ký khoa');
  }
  return user;
}

export async function changePassword(user, { currentPassword, newPassword }) {
  if (!(await bcrypt.compare(currentPassword, user.passwordHash))) {
    throw new AppError(400, 'WRONG_PASSWORD', 'Mật khẩu hiện tại không đúng');
  }
  if (newPassword === currentPassword) {
    const message = 'Mật khẩu mới phải khác mật khẩu hiện tại';
    throw new AppError(400, 'SAME_PASSWORD', message, [{ field: 'newPassword', message }]);
  }
  user.passwordHash = await hashPassword(newPassword);
  user.mustChangePassword = false;
  user.tokenVersion += 1;
  await user.save();
  return user;
}
