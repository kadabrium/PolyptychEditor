import { Schema } from 'mongoose';
import type { PagePresetData, UserFilesData } from 'polyptych_contracts';


// Shared nested file content; these schemas do not create separate collections.
const fileContentFields = {
  id: { type: String, required: true },
  name: { type: String, required: true },
  text: { type: String, default: '' },
};

const fileContentSchema = new Schema(fileContentFields, { _id: false });
const workspaceFileSchema = new Schema({
  ...fileContentFields,
  readOnly: { type: Boolean, default: false },
}, { _id: false });

// Complete snapshot embedded in the preset, also used by the run contracts.
const snapshotSchema = new Schema({
  schemaVersion: { type: Number, enum: [1], required: true },
  language: { type: String, enum: ['python', 'javascript'], required: true },
  environmentId: { type: String, required: true },
  entryFileId: { type: String, required: true },
  templateId: String,
  files: { type: [workspaceFileSchema], required: true, default: undefined },
}, { _id: false });


// Dates and Mongo document metadata stay backend-only.
export interface PagePresetRecord extends PagePresetData {
  createdAt: Date;
  updatedAt: Date;
}
export const pagePresetSchema = new Schema<PagePresetRecord>({
  pageId: { type: String, required: true },
  snapshot: { type: snapshotSchema, required: true },
  presetVersion: { type: Number, required: true },
  manifestFrozen: { type: Boolean, required: true, default: false },
  authorIds: [{ type: String, required: true }],
}, { timestamps: true, versionKey: false });

pagePresetSchema.index({ pageId: 1 }, { unique: true });

// ----- saved user files -----
// Each record owns its complete editable file set, including names.
export interface UserFilesRecord extends UserFilesData {
  createdAt: Date;
  updatedAt: Date;
}
export const userFilesSchema = new Schema<UserFilesRecord>({
  pageId: { type: String, required: true },
  userId: { type: String, required: true },
  files: { type: [fileContentSchema], required: true, default: undefined },
  saveVersion: { type: Number, required: true },
}, { timestamps: true, versionKey: false });

userFilesSchema.index({ pageId: 1, userId: 1 }, { unique: true });

