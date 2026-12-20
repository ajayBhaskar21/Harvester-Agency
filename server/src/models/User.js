import mongoose from 'mongoose';

const userSchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    phone: { type: String, required: true, unique: true, index: true },
    passwordHash: { type: String, required: true },
    role: { type: String, enum: ['ADMIN', 'SUPERADMIN'], default: 'ADMIN' },
  },
  { timestamps: true, collection: 'users' }
);

export default mongoose.model('User', userSchema);
