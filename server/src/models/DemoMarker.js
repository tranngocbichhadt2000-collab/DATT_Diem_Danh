import mongoose from 'mongoose';

// Present only in databases that the seed script filled itself.
export const DemoMarker = mongoose.model(
  'DemoMarker',
  new mongoose.Schema({ createdAt: { type: Date, required: true } }),
);
