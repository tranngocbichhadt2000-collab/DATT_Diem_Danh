import mongoose from 'mongoose';

// Transactions that touch the same lock document conflict, so MongoDB runs them one at a time.
const lockSchema = new mongoose.Schema({ _id: String, count: { type: Number, default: 0 } });

export const Lock = mongoose.model('Lock', lockSchema);
