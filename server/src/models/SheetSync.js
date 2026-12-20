import mongoose from 'mongoose';

// One record per day that was sent to the Google Sheet activity log.
const sheetSyncSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    date: { type: String, required: true, index: true },
    status: { type: String, enum: ['SENT', 'FAILED'], default: 'SENT' },
    rows: { type: Number, default: 0 },
    // Harvest record ids already added to the sheet for this day.
    recordIds: { type: [String], default: [] },
    error: { type: String, default: '' },
    syncedAt: { type: Date, default: Date.now },
  },
  { collection: 'sheetSyncs' }
);

sheetSyncSchema.index({ owner: 1, date: 1 }, { unique: true });

export default mongoose.model('SheetSync', sheetSyncSchema);
