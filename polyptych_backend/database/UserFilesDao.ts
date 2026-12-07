import { mongo, type Model } from 'mongoose';
import type { SaveUserFilesRequest } from 'polyptych_contracts';
import type { UserFilesRecord } from './Schemas';
import type { PresetDao } from './PresetDao';

export class UserFilesDao {
  constructor(private readonly model: Model<UserFilesRecord>, private readonly presets: PresetDao) {}

  // Always use the authenticated caller's ID, never an ID supplied in the body.
  get(pageId: string, userId: string): Promise<UserFilesRecord | null> {
    return this.model.findOne({ pageId, userId }).lean<UserFilesRecord>().exec();
  }

  async save(pageId: string, userId: string, request: SaveUserFilesRequest): Promise<UserFilesRecord | null> {
    const { files, expectedSaveVersion } = request;
    const preset = await this.presets.get(pageId);
    if (!preset?.manifestFrozen) throw new Error('PRESET_NOT_PUBLISHED');

    // Only this check is needed here: the personal record cannot alter locked files.
    const writableIds = new Set(preset.snapshot.files.filter(file => !file.readOnly).map(file => file.id));
    if (files.length !== writableIds.size) throw new Error('INVALID_USER_FILES');
    for (const file of files) {
      if (!writableIds.delete(file.id)) throw new Error('INVALID_USER_FILES');
    }

    if (expectedSaveVersion === null) {
      try {
        const created = await this.model.create({ pageId, userId, files, saveVersion: 1 });
        return created.toObject();
      } catch (error) {
        if (error instanceof mongo.MongoServerError && error.code === 11000) return null;
        throw error;
      }
    }
    return this.model.findOneAndUpdate({ pageId, userId, saveVersion: expectedSaveVersion }, {
      $set: { files },
      $inc: { saveVersion: 1 },
    }, { new: true, runValidators: true }).lean<UserFilesRecord>().exec();
  }
}
