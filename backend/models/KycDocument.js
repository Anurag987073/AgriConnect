import mongoose from 'mongoose';
import { DOC_TYPES } from '../services/kycRules.js';

// One row per person per document type. The file bytes sit in MongoDB (not on a public folder, and not on a disk that is wiped on deploy)
// and are only ever returned by an authenticated endpoint to the owner or an admin.
const schema = new mongoose.Schema(
  {
    user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
    type: { type: String, enum: DOC_TYPES, required: true },
    mime: { type: String, required: true },
    size: { type: Number, required: true },
    data: { type: Buffer, required: true, select: false },
  },
  { timestamps: true }
);
schema.index({ user: 1, type: 1 }, { unique: true });
export const KycDocument = mongoose.model('KycDocument', schema);
