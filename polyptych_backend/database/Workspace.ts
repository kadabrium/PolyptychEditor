import {
  LANGUAGES,
  type PagePresetData, type UserFileData, type WorkspaceSnapshot,
} from 'polyptych_contracts';

// initial preset may contain editable files, but on subsequent retrieval
// user files of same name should override them; locked files are still
// from the preset.

// validate and extract names and ids, assuming only mutable files are sent
export function validateUserFiles(preset: PagePresetData, files: UserFileData[]) {
  const locked = preset.snapshot.files.filter(file => file.readOnly);
  const ids = new Set(locked.map(file => file.id));
  const names = new Set(locked.map(file => file.name.toLowerCase()));
  for (const file of files) {
    if (typeof file.id !== 'string' || !file.id || typeof file.name !== 'string'
      || !/^[A-Za-z0-9_][A-Za-z0-9_.-]*$/.test(file.name) || file.name.includes('..')
      || typeof file.text !== 'string' || ids.has(file.id) || names.has(file.name.toLowerCase())) {
      throw new Error('INVALID_USER_FILES');
    }
    ids.add(file.id);
    names.add(file.name.toLowerCase());
  }

  // The entry may be renamed, but it must remain present and executable.
  const entry = [...locked, ...files].find(file => file.id === preset.snapshot.entryFileId);
  if (!entry || !entry.name.endsWith(LANGUAGES[preset.snapshot.language].sourceExtension)) {
    throw new Error('INVALID_USER_FILES');
  }
}

// full workspace: preset readonly files and user other files
// (same composition can be used for a run with unsaved personal files)
export function composeWorkspace(preset: PagePresetData, files: UserFileData[]|null): 
  WorkspaceSnapshot {
  // Use null only before the first save; an empty saved set must not restore starters.
  if (files === null) {
    return { ...preset.snapshot, files: preset.snapshot.files.map(file => ({ ...file })) };
  }
  validateUserFiles(preset, files);

  // overwrite preset mutable files with user ones
  return {
    ...preset.snapshot,
    files: [
      ...preset.snapshot.files.filter(file => file.readOnly).map(file => ({ ...file })),
      ...files.map(({ id, name, text }) => ({ id, name, text, readOnly: false })),
    ],
  };
}
