import { randomInt } from 'node:crypto';
import { AppError, notFound } from '../../lib/errors.js';
import { findPage, searchFilter } from '../../lib/request.js';
import { CourseClass } from '../../models/CourseClass.js';
import { publicUser, User } from '../../models/User.js';
import { hashPassword } from '../auth/service.js';

// Without I, l, O, 0 and 1, which are easy to misread on paper.
const PASSWORD_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnpqrstuvwxyz23456789';

export const randomPassword = () =>
  Array.from({ length: 10 }, () => PASSWORD_ALPHABET[randomInt(PASSWORD_ALPHABET.length)]).join('');

async function findUser(id) {
  const user = await User.findById(id);
  if (!user) throw notFound('Không tìm thấy tài khoản');
  return user;
}

async function peopleOf(semester) {
  const [students, lecturers] = await Promise.all(
    ['students', 'lecturer'].map((field) => CourseClass.distinct(field, { semester })),
  );
  return [...students, ...lecturers];
}

export async function listUsers({ search, role, active, semester, page, pageSize }) {
  const filter = {
    ...searchFilter(search),
    ...(role && { role }),
    ...(active !== undefined && { active }),
    ...(semester && { _id: { $in: await peopleOf(semester) } }),
  };
  const { rows, total } = await findPage(User, filter, { page, pageSize, sort: { code: 1 } });
  return { items: rows.map(publicUser), total };
}

export async function createUser(fields) {
  const initialPassword = randomPassword();
  const user = await User.create({
    ...fields,
    passwordHash: await hashPassword(initialPassword),
    mustChangePassword: true,
  });
  return { user: publicUser(user), initialPassword };
}

export async function updateUser(id, changes, actor) {
  const user = await findUser(id);
  if (changes.active === false && user.equals(actor)) {
    throw new AppError(409, 'OWN_ACCOUNT', 'Bạn không thể khóa tài khoản của chính mình');
  }
  if (changes.active === false && user.active) user.tokenVersion += 1;
  user.set(changes);
  await user.save();
  return publicUser(user);
}

export async function resetPassword(id, actor) {
  const user = await findUser(id);
  // It would end the login that has to show the new password.
  if (user.equals(actor)) {
    throw new AppError(409, 'OWN_ACCOUNT', 'Hãy đổi mật khẩu của chính bạn ở trang hồ sơ');
  }
  const initialPassword = randomPassword();
  user.passwordHash = await hashPassword(initialPassword);
  user.mustChangePassword = true;
  user.tokenVersion += 1;
  await user.save();
  return { initialPassword };
}
