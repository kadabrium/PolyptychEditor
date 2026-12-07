import type { Connection } from 'mongoose';
import { databaseModels } from './Models';
import { PresetDao } from './PresetDao';
import { UserFilesDao } from './UserFilesDao';

export { PresetDao } from './PresetDao';
export { UserFilesDao } from './UserFilesDao';
export { composeWorkspace } from './Workspace';
export { pagePresetSchema, userFilesSchema } from './Schemas';
export type { PagePresetRecord, UserFilesRecord } from './Schemas';

// Host index calls this after starting a db connection with db url, 
// to let the router access the full db handle in one place with preset 
// and userfiles DAOs with indexed models.
export function createDatabase(connection: Connection) {
  const models = databaseModels(connection);
  const presetsDao = new PresetDao(models.presets);
  const userFilesDao = new UserFilesDao(models.userFiles, presetsDao);

  return {
    presets: presetsDao,
    userFiles: userFilesDao,
    ensureIndexes: async()=> {
      await Promise.all([models.presets.createIndexes(), models.userFiles.createIndexes()]);
    }
  };
}
export type PolyptychDatabase = ReturnType<typeof createDatabase>;
