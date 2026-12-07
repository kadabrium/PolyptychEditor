import { Schema } from 'mongoose';
import type { PagePresetData, UserFilesData } from 'polyptych_contracts';

// Dates and Mongo document metadata stay backend-only.
export interface PagePresetRecord extends PagePresetData {
  createdAt: Date;
  updatedAt: Date;
}

export interface UserFilesRecord extends UserFilesData {
  createdAt: Date;
  updatedAt: Date;
}

const workspaceFileSchema = new Schema({
  id: { type: String, required: true },
  name: { type: String, required: true },
  text: { type: String, default: '' }, // Empty source/data files are valid.
  readOnly: { type: Boolean, default: false },
}, { _id: false });

const snapshotSchema = new Schema({
  schemaVersion: { type: Number, enum: [1], required: true },
  language: { type: String, enum: ['python', 'javascript'], required: true },
  environmentId: { type: String, required: true },
  entryFileId: { type: String, required: true },
  templateId: String,
  files: { type: [workspaceFileSchema], required: true, default: undefined },
}, { _id: false });

export const pagePresetSchema = new Schema<PagePresetRecord>({
  pageId: { type: String, required: true },
  snapshot: { type: snapshotSchema, required: true },
  presetVersion: { type: Number, required: true },
  manifestFrozen: { type: Boolean, required: true, default: false },
  authorIds: [{ type: String, required: true }],
}, { timestamps: true, versionKey: false });

pagePresetSchema.index({ pageId: 1 }, { unique: true });

const userFileSchema = new Schema({
  id: { type: String, required: true },
  text: { type: String, default: '' },
}, { _id: false });

export const userFilesSchema = new Schema<UserFilesRecord>({
  pageId: { type: String, required: true },
  userId: { type: String, required: true },
  files: { type: [userFileSchema], required: true, default: undefined },
  saveVersion: { type: Number, required: true },
}, { timestamps: true, versionKey: false });

userFilesSchema.index({ pageId: 1, userId: 1 }, { unique: true });

