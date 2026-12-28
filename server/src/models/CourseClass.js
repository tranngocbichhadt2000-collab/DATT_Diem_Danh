import mongoose from 'mongoose';
import { normalizeSearch } from '../lib/text.js';

const { ObjectId } = mongoose.Schema.Types;

const courseClassSchema = new mongoose.Schema(
  {
    code: { type: String, required: true, unique: true, trim: true, uppercase: true },
    subject: { type: ObjectId, ref: 'Subject', required: true, index: true },
    lecturer: { type: ObjectId, ref: 'User', required: true, index: true },
    semester: { type: String, required: true, trim: true, index: true },
    students: { type: [{ type: ObjectId, ref: 'User' }], index: true },
    absenceLimitPercent: { type: Number, default: 20, min: 1, max: 100 },
    searchText: String,
  },
  { timestamps: true },
);

courseClassSchema.pre('validate', function setSearchText() {
  this.searchText = normalizeSearch(this.code);
});

export const CourseClass = mongoose.model('CourseClass', courseClassSchema);
