// Resolved from the host's session on the backend, never from a browser user ID.
export interface PageAccessData {
  userId: string | null;
  canPublishPreset: boolean;
}
