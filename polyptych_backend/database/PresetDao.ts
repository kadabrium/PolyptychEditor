import { mongo, type Model } from 'mongoose';
import type { SavePagePresetRequest, WorkspaceSnapshot } from 'polyptych_contracts';
import type { PagePresetRecord } from './Schemas';

// Once a preset is initially published, only read-only file text may change
function isPublishedUpdate(before: WorkspaceSnapshot, after: WorkspaceSnapshot): boolean {
  if (before.schemaVersion !== after.schemaVersion || before.language !== after.language
    || before.environmentId !== after.environmentId || before.entryFileId !== after.entryFileId
    || before.templateId !== after.templateId || before.files.length !== after.files.length) return false;

  const files = new Map(before.files.map(file => [file.id, file]));

  return after.files.every(file => {
    const previous = files.get(file.id);
    files.delete(file.id);
    return previous !== undefined && previous.name === file.name
      && Boolean(previous.readOnly) === Boolean(file.readOnly)
      && (previous.readOnly || previous.text === file.text);
  });
}

export class PresetDao {

  constructor(private readonly model: Model<PagePresetRecord>) {}

  get(pageId: string): Promise<PagePresetRecord|null> {
    
    return this.model.findOne({ pageId }).lean<PagePresetRecord>().exec();
  }

  // The route authorizes page editing first. userId comes from host auth.
  // null means a missing preset or a save-version conflict; routes can map it to 409.
  async save(pageId: string, userId: string, request: SavePagePresetRequest) {
    const { snapshot, expectedPresetVersion } = request;
    if (expectedPresetVersion === null) {
      try {
        const created = await this.model.create({
          pageId, snapshot, presetVersion: 1, manifestFrozen: false, authorIds: [userId],
        });
        return created.toObject();
      } catch (error) {
        if (error instanceof mongo.MongoServerError && error.code === 11000) return null;
        throw error;
      }
    }

    const current = await this.get(pageId);
    if (!current || current.presetVersion !== expectedPresetVersion) return null;
    if (current.manifestFrozen && !isPublishedUpdate(current.snapshot, snapshot)) {
      throw new Error('PRESET_MANIFEST_FROZEN');
    }
    // A competing save/freeze also increments the version, preventing stale writes.
    return this.model.findOneAndUpdate({ pageId, presetVersion: expectedPresetVersion }, 
        {$set: { snapshot },
        $addToSet: { authorIds: userId },
        $inc: { presetVersion: 1 }}, 
        { new: true, runValidators: true }
      )
      .lean<PagePresetRecord>()
      .exec();
  }

  // Call before the host publishes the page. Only read-only text can change afterward.
  freezeManifest(pageId: string, userId: string, expectedPresetVersion: number) {

    return this.model.findOneAndUpdate({ pageId, presetVersion: expectedPresetVersion }, 
        { $set: { manifestFrozen: true },
          $addToSet: { authorIds: userId },
          $inc: { presetVersion: 1 }}, 
        { new: true, runValidators: true }
      )
      .lean<PagePresetRecord>()
      .exec();
  }
}
