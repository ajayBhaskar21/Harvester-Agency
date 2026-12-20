import mongoose from 'mongoose';

const expenseSchema = new mongoose.Schema(
  {
    owner: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    machine: { type: mongoose.Schema.Types.ObjectId, ref: 'Machine', required: true, index: true },
    category: {
      type: String,
      enum: ['DIESEL', 'REPAIRS', 'MAINTENANCE', 'TRANSPORT', 'DRIVER', 'OTHER'],
      required: true,
    },
    amount: { type: Number, required: true },
    expenseDate: { type: Date, required: true },
    description: { type: String, default: '' },
    receiptUrl: { type: String, default: '' },
    isArchived: { type: Boolean, default: false },
  },
  { timestamps: true, collection: 'expenses' }
);

export default mongoose.model('Expense', expenseSchema);
