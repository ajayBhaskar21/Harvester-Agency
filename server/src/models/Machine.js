import mongoose from 'mongoose';

const machineSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    name: { type: String, required: true, trim: true },
    registrationNumber: { type: String, trim: true, default: '' },
    type: { type: String, trim: true, default: '' },
    ownership: { type: String, enum: ['AGENCY', 'RENTED'], required: true },
    ownerName: { type: String, trim: true, default: '' },
    ownerPhone: { type: String, trim: true, default: '' },
    pricingType: { type: String, enum: ['PER_ACRE', 'PER_DAY', 'FIXED'], default: 'PER_ACRE' },
    rate: { type: Number, default: 0 },
    status: { type: String, enum: ['AVAILABLE', 'IN_USE', 'MAINTENANCE'], default: 'AVAILABLE' },
    notes: { type: String, trim: true, default: '' },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'machines' }
);

export default mongoose.model('Machine', machineSchema);
