import mongoose from 'mongoose';

const farmerSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, trim: true, default: '' },
    phone: { type: String, required: true, index: true, trim: true },
    village: { type: String, trim: true, default: '' },
    isArchived: { type: Boolean, default: false },
    totalRecords: { type: Number, default: 0 },
    totalAcres: { type: Number, default: 0 },
    totalBilled: { type: Number, default: 0 },
    totalPaid: { type: Number, default: 0 },
    totalPending: { type: Number, default: 0 },
  },
  { timestamps: true, collection: 'farmers' }
);

export default mongoose.model('Farmer', farmerSchema);
