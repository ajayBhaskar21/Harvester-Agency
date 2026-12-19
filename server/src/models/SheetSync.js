import mongoose from 'mongoose';

// One record per day that was sent to the Google Sheet activity log.
const sheetSyncSchema = new mongoose.Schema(
  {
    date: { type: String, required: true, unique: true, index: true },
    status: { type: String, enum: ['SENT', 'FAILED'], default: 'SENT' },
    rows: { type: Number, default: 0 },
    // Harvest record ids already added to the sheet for this day.
    recordIds: { type: [String], default: [] },
    error: { type: String, default: '' },
    syncedAt: { type: Date, default: Date.now },
  },
  { collection: 'sheetSyncs' }
);

export default mongoose.model('SheetSync', sheetSyncSchema);
