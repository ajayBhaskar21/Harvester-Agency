import mongoose from 'mongoose';

const whatsappMessageSchema = new mongoose.Schema(
  {
    messageType: { type: String, enum: ['INITIAL', 'REMINDER'], required: true },
    messageContent: { type: String, required: true },
    amount: { type: Number, required: true },
    paidAmount: { type: Number, required: true },
    pendingAmount: { type: Number, required: true },
    deliveryStatus: { type: String, enum: ['LINK_OPENED', 'SENT_CONFIRMED'], default: 'LINK_OPENED' },
    openedAt: { type: Date, default: Date.now },
  },
  { _id: true }
);

const harvestRecordSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    recordCode: { type: String },
    farmer: { type: mongoose.Schema.Types.ObjectId, ref: 'Farmer', required: true, index: true },
    machine: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', required: true, index: true },
    harvestDate: { type: Date, required: true, index: true },
    acres: { type: Number, required: true },

    farmerPricingType: { type: String, enum: ['PER_ACRE', 'FIXED'], required: true },
    farmerRate: { type: Number, required: true },
    totalFarmerAmount: { type: Number, required: true },

    machinePricingType: { type: String, enum: ['PER_ACRE', 'PER_DAY', 'FIXED'], required: true },
    machineRate: { type: Number, required: true },
    totalMachineAmount: { type: Number, required: true },

    farmerPaidAmount: { type: Number, default: 0 },
    farmerPendingAmount: { type: Number, required: true },
    paymentStatus: { type: String, enum: ['UNPAID', 'PARTIAL', 'PAID'], default: 'UNPAID', index: true },

    recordStatus: { type: String, enum: ['OPEN', 'CLOSED'], default: 'OPEN', index: true },
    closeReason: { type: String, enum: ['SETTLED', 'WRITTEN_OFF', null], default: null },
    closedAt: Date,
    remarks: { type: String, default: '' },

    whatsappMessages: [whatsappMessageSchema],
  },
  { timestamps: true, collection: 'harvestRecords' }
);

harvestRecordSchema.index({ owner: 1, recordCode: 1 }, { unique: true });

export default mongoose.model('HarvestRecord', harvestRecordSchema);
