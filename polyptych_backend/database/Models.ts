import type { Connection, Model } from 'mongoose';
import {
  pagePresetSchema, userFilesSchema,
  type PagePresetRecord, type UserFilesRecord,
} from './Schemas';

// index both subdbs under the connection and compile schemas
// forwarded by index::createDatabase to host, injected into the respective dao
export function databaseModels(connection: Connection) {
 
  const presets = (connection.models.PolyptychPreset as Model<PagePresetRecord>|undefined)
                                      // connection.models name, schema, collection name
    ?? connection.model<PagePresetRecord>('PolyptychPreset', pagePresetSchema, 'presets');
  
  const userFiles = (connection.models.PolyptychUserFiles as Model<UserFilesRecord>|undefined)
    ?? connection.model<UserFilesRecord>('PolyptychUserFiles', userFilesSchema, 'userfiles');

    return { presets, userFiles };
}
