import type { Connection } from 'mongoose';
import { databaseModels } from './Models';
import { PresetDao } from './PresetDao';
import { UserFilesDao } from './UserFilesDao';

export { PresetDao } from './PresetDao';
export { UserFilesDao } from './UserFilesDao';
export { pagePresetSchema, userFilesSchema } from './Schemas';
export type { PagePresetRecord, UserFilesRecord } from './Schemas';

// Host startup, after its Atlas connection is ready:
// const database = createDatabase(mongoose.connection);
// await database.ensureIndexes(); // uniqueness is necessary for first-save conflicts
// Pass database to the router/services; this module never opens a connection.
// Routes own page authorization, CSRF and workspace filename/size validation.
// Load/Run services compose current preset locked files with personal writable text.
export function createDatabase(connection: Connection) {
  const models = databaseModels(connection);
  const presets = new PresetDao(models.presets);
  return {
    presets,
    userFiles: new UserFilesDao(models.userFiles, presets),
    async ensureIndexes(): Promise<void> {
      await Promise.all([models.presets.createIndexes(), models.userFiles.createIndexes()]);
    },
  };
}

export type PolyptychDatabase = ReturnType<typeof createDatabase>;
