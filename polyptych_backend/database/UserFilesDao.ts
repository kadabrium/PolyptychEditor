import { mongo, type Model } from 'mongoose';
import type { PageWorkspaceData, SaveUserFilesRequest } from 'polyptych_contracts';
import type { UserFilesRecord } from './Schemas';
import type { PresetDao } from './PresetDao';
import { composeWorkspace, validateUserFiles } from './Workspace';

export class UserFilesDao {

  constructor(private readonly model: Model<UserFilesRecord>, private readonly presets: PresetDao) {}

  // Always use the authenticated caller's ID, never an ID supplied in the body.
  get(pageId: string, userId: string): Promise<UserFilesRecord|null> {
    return this.model.findOne({ pageId, userId }).lean<UserFilesRecord>().exec();
  }
  
  // Contents of full workspace
  // Resolve current locked contents without restoring files the user deleted.
  async getWorkspace(pageId: string, userId: string|null): Promise<PageWorkspaceData|null> {
    const preset = await this.presets.get(pageId);
    if (!preset) return null;
    if (!preset.manifestFrozen) throw new Error('PRESET_NOT_PUBLISHED');
    const saved = userId === null ? null : await this.get(pageId, userId);
    return {
      pageId,
      snapshot: composeWorkspace(preset, saved ? saved.files : null),
      presetVersion: preset.presetVersion,
      saveVersion: saved?.saveVersion ?? null,
    };
  }

  async save(pageId: string, userId: string, request: SaveUserFilesRequest) {
    const { files, expectedSaveVersion } = request;
    const preset = await this.presets.get(pageId);

    // disabled until preset publishing routes arrive
    //if (!preset?.manifestFrozen) throw new Error('PRESET_NOT_PUBLISHED');
    //validateUserFiles(preset, files);
    // Persist only shared content fields; callers cannot supply lock flags.
    const editableFiles = files.map(({ id, name, text }) => ({ id, name, text }));

    if (expectedSaveVersion == null) {
      try {
        const created = await this.model.create({ pageId, userId, files: editableFiles, saveVersion: 1 });
        return created.toObject();
      } 
      catch (error) { // duplicate
        if (error instanceof mongo.MongoServerError && error.code === 11000) return null;
        throw error;
      }
    }

    const saved = this.model.findOneAndUpdate({ pageId, userId, saveVersion: expectedSaveVersion }, 
      {
        $set: { files: editableFiles },
        $inc: { saveVersion: 1 },
      }, 
      { returnDocument: "after", runValidators: true, upsert: true }
    );
    
    return saved.lean<UserFilesRecord>().exec();
    
    /*return this.model.findOneAndUpdate({ pageId, userId, saveVersion: expectedSaveVersion }, 
      {
        $set: { files: editableFiles },
        $inc: { saveVersion: 1 },
      }, 
      { new: true, runValidators: true }
    )
    .lean<UserFilesRecord>().exec();*/

  }


}
