import mongoose from 'mongoose';
import { normalizeSearch } from '../lib/text.js';

export const ROLES = ['student', 'lecturer', 'admin'];

const userSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    fullName: { type: String, required: true, trim: true },
    email: { type: String, required: true, unique: true, trim: true, lowercase: true },
    passwordHash: { type: String, required: true },
    role: { type: String, required: true, enum: ROLES },
    adminClass: { type: String, trim: true, default: '' },
    active: { type: Boolean, default: true },
    mustChangePassword: { type: Boolean, default: false },
    tokenVersion: { type: Number, default: 0 },
    searchText: String,
  },
  { timestamps: true },
);

userSchema.index({ role: 1, code: 1 });
userSchema.pre('validate', function setSearchText() {
  this.searchText = normalizeSearch(`${this.code} ${this.fullName} ${this.email}`);
});

export const User = mongoose.model('User', userSchema);

export const publicUser = (user) => ({
  id: String(user._id),
  code: user.code,
  fullName: user.fullName,
  email: user.email,
  role: user.role,
  adminClass: user.adminClass,
  active: user.active,
  mustChangePassword: user.mustChangePassword,
});
