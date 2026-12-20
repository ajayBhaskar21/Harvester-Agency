import mongoose from 'mongoose';

const farmerPaymentSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    harvestRecord: { type: mongoose.Schema.Types.ObjectId, ref: 'HarvestRecord', required: true, index: true },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
    amount: { type: Number, required: true, min: 1 },
    method: { type: String, enum: ['CASH', 'UPI', 'BANK', 'OTHER'], default: 'CASH' },
    paidAt: { type: Date, default: Date.now },
    referenceNote: { type: String, default: '' },
    idempotencyKey: { type: String, unique: true, sparse: true },
    recordedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User' },
  },
  { timestamps: { createdAt: true, updatedAt: false }, collection: 'farmerPayments' }
);

export default mongoose.model('FarmerPayment', farmerPaymentSchema);
