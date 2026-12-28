import { notFound } from './errors.js';
import { escapeRegex, normalizeSearch } from './text.js';
import { z } from './zod.js';

const OBJECT_ID = /^[0-9a-f]{24}$/i;

export const objectId = z.string().regex(OBJECT_ID, 'Mã định danh không hợp lệ');
export const optionalText = z.string().trim().max(200).default('');
export const requiredText = (message, max = 200) => z.string().trim().min(1, message).max(max);

export const listQuery = {
  search: optionalText,
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
};

// A malformed id in the address is simply an address that does not exist.
export function checkIds(router, ...names) {
  for (const name of names) {
    router.param(name, (req, res, next, value) =>
      next(OBJECT_ID.test(value) ? undefined : notFound()),
    );
  }
}

// Every word has to appear, in any order.
export const searchFilter = (search) => {
  const words = normalizeSearch(search).split(/\s+/).filter(Boolean);
  return words.length
    ? { $and: words.map((word) => ({ searchText: { $regex: escapeRegex(word) } })) }
    : {};
};

export async function findPage(model, filter, { page, pageSize, sort, populate = [] }) {
  const [rows, total] = await Promise.all([
    model
      .find(filter)
      .sort(sort)
      .skip((page - 1) * pageSize)
      .limit(pageSize)
      .populate(populate),
    model.countDocuments(filter),
  ]);
  return { rows, total };
}
