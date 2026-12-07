import type { Connection, Model } from 'mongoose';
import {
  pagePresetSchema, userFilesSchema,
  type PagePresetRecord, type UserFilesRecord,
} from './Schemas';

// Compile schemas on the host's connection, then inject these models into DAOs.
export function databaseModels(connection: Connection) {
  // connection.models name, schema, collection name
  const presets = (connection.models.PolyptychPreset as Model<PagePresetRecord> | undefined)
    ?? connection.model<PagePresetRecord>('PolyptychPreset', pagePresetSchema, 'presets');
  
  const userFiles = (connection.models.PolyptychUserFiles as Model<UserFilesRecord> | undefined)
    ?? connection.model<UserFilesRecord>('PolyptychUserFiles', userFilesSchema, 'userfiles');

    return { presets, userFiles };
}
