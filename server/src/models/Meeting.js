import mongoose from 'mongoose';

const { ObjectId } = mongoose.Schema.Types;

const meetingSchema = new mongoose.Schema(
  {
    courseClass: { type: ObjectId, ref: 'CourseClass', required: true },
    startAt: { type: Date, required: true },
    endAt: { type: Date, required: true },
    room: { type: String, required: true, trim: true },
    status: { type: String, enum: ['scheduled', 'cancelled'], default: 'scheduled' },
    // 'manual' means a person added or changed it, so importing a timetable leaves it alone.
    source: { type: String, enum: ['import', 'manual'], required: true },
    // Where the timetable put it, kept when it is moved, so an import does not refill the old slot.
    originalStartAt: Date,
    // Raised when a session opens, so opening and importing cannot overlap unnoticed.
    sessionCount: { type: Number, default: 0 },
  },
  { timestamps: true },
);

meetingSchema.index({ courseClass: 1, startAt: 1 });
meetingSchema.index({ startAt: 1 });

export const Meeting = mongoose.model('Meeting', meetingSchema);
