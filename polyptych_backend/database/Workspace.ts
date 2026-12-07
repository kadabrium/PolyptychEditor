import {
  LANGUAGES,
  type PagePresetData, type UserFileData, type WorkspaceSnapshot,
} from 'polyptych_contracts';

// Personal files replace the entire editable set; locked IDs and names are fixed.
export function validateUserFiles(preset: PagePresetData, files: UserFileData[]): void {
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

// Use null only before the first save; an empty saved set must not restore starters.
// The same composition can be used for a run with unsaved personal files.
export function composeWorkspace(
  preset: PagePresetData, files: UserFileData[] | null,
): WorkspaceSnapshot {
  if (files === null) {
    return { ...preset.snapshot, files: preset.snapshot.files.map(file => ({ ...file })) };
  }
  validateUserFiles(preset, files);
  return {
    ...preset.snapshot,
    files: [
      ...preset.snapshot.files.filter(file => file.readOnly).map(file => ({ ...file })),
      ...files.map(({ id, name, text }) => ({ id, name, text, readOnly: false })),
    ],
  };
}
