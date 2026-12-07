
export type Theme = 'light' | 'dark' | 'auto';

export interface EditorSettings {
  theme: Theme;
  readOnly: boolean;
}

export const DEFAULT_EDITOR_SETTINGS: Readonly<EditorSettings> = {
  theme: 'auto',
  readOnly: false,
};

// Upper bounds, counted in UTF-8 bytes (design §7 "Limits"). Hosts can only
// lower them.
export const DEFAULT_EDITOR_LIMITS = {
  maxFiles: 32,
  maxFileBytes: 128 * 1024,
  maxTotalBytes: 1024 * 1024,
  maxStdinBytes: 64 * 1024,
  maxNameLength: 80,
} as const;

export type WorkspaceLimits = { -readonly [K in keyof typeof DEFAULT_EDITOR_LIMITS]: number };


