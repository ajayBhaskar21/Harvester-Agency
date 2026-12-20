import mongoose from 'mongoose';

const settlementPaymentSchema = new mongoose.Schema(
  {
    amount: { type: Number, required: true },
    method: { type: String, enum: ['CASH', 'UPI', 'BANK', 'OTHER'], default: 'CASH' },
    paidAt: { type: Date, default: Date.now },
    note: { type: String, default: '' },
  },
  { _id: true }
);

const machineSettlementSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    machine: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', required: true, index: true },
    ownerName: { type: String, default: '' },
    periodStart: Date,
    periodEnd: Date,
    totalAcres: { type: Number, default: 0 },
    grossMachineAmount: { type: Number, required: true },
    totalExpensesDeducted: { type: Number, default: 0 },
    netPayable: { type: Number, required: true },
    paidAmount: { type: Number, default: 0 },
    pendingAmount: { type: Number, required: true },
    status: { type: String, enum: ['OPEN', 'PARTIAL', 'SETTLED'], default: 'OPEN' },
    payments: [settlementPaymentSchema],
  },
  { timestamps: true, collection: 'machineSettlements' }
);

export default mongoose.model('MachineSettlement', machineSettlementSchema);
