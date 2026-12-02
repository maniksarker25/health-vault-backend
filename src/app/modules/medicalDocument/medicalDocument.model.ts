import { model, Schema, Types } from 'mongoose';

export const DOCUMENT_CATEGORIES = ['PRESCRIPTION', 'LAB_RESULT', 'IMAGING', 'VACCINATION', 'REPORT', 'OTHER'] as const;
export const DOCUMENT_STATUS = ['PENDING', 'APPROVED', 'REJECTED'] as const;

export interface IMedicalDocument {
  _id?: Types.ObjectId;
  normalUserId: Types.ObjectId;
  user: Types.ObjectId;
  title: string;
  category: (typeof DOCUMENT_CATEGORIES)[number];
  tags: string[];
  forWhom: 'SELF' | 'FAMILY';
  familyMemberName?: string;
  documentDate?: Date;
  file: string;
  fileType: string;
  fileSize: number;
  status: (typeof DOCUMENT_STATUS)[number];
  moderationNote?: string;
  shareToken?: string; // sha256 of the token handed to the user
  shareExpiresAt?: Date;
  createdAt?: Date;
}

const medicalDocumentSchema = new Schema<IMedicalDocument>(
  {
    normalUserId: { type: Schema.Types.ObjectId, ref: 'NormalUser', required: true },
    user: { type: Schema.Types.ObjectId, ref: 'User', required: true },
    title: { type: String, required: true, trim: true },
    category: { type: String, enum: DOCUMENT_CATEGORIES, default: 'OTHER' },
    tags: { type: [String], default: [] },
    forWhom: { type: String, enum: ['SELF', 'FAMILY'], default: 'SELF' },
    familyMemberName: { type: String, trim: true },
    documentDate: { type: Date },
    file: { type: String, required: true },
    fileType: { type: String, required: true },
    fileSize: { type: Number, required: true },
    status: { type: String, enum: DOCUMENT_STATUS, default: 'PENDING' },
    moderationNote: { type: String },
    shareToken: { type: String },
    shareExpiresAt: { type: Date },
  },
  { timestamps: true },
);

medicalDocumentSchema.index({ normalUserId: 1, createdAt: -1 });
medicalDocumentSchema.index({ normalUserId: 1, tags: 1 });
medicalDocumentSchema.index({ status: 1, createdAt: -1 });
medicalDocumentSchema.index({ shareToken: 1 }, { unique: true, sparse: true });

// new collection name: the old one stored one document per user
const MedicalDocument = model<IMedicalDocument>('MedicalDocument', medicalDocumentSchema, 'medicalfiles');
export default MedicalDocument;
