import mongoose from 'mongoose';
import { normalizeSearch } from '../lib/text.js';

const subjectSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    name: { type: String, required: true, trim: true },
    credits: { type: Number, required: true, min: 1, max: 20 },
    searchText: String,
  },
  { timestamps: true },
);

subjectSchema.pre('validate', function setSearchText() {
  this.searchText = normalizeSearch(`${this.code} ${this.name}`);
});

export const Subject = mongoose.model('Subject', subjectSchema);

export const publicSubject = (subject) => ({
  id: String(subject._id),
  code: subject.code,
  name: subject.name,
  credits: subject.credits,
});
