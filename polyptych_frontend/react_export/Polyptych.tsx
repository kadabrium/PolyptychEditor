
import type { CSSProperties } from 'react';

export interface PolyptychProps {
  pageId: string;
  /** Root-relative or absolute URL of the built editor's index.html. */
  editorUrl?: string;
  /** Root-relative or absolute mount URL of the host's Polyptych API. */
  apiBase?: string;
  /** Start with empty main.py contents; still check preset status and host permissions. */
  loadPreset?: boolean;
  className?: string;
  style?: CSSProperties;
}

// Only the iframe wrapper is imported by the host; Monaco stays in its own bundle.
export default function Polyptych({
  pageId,
  editorUrl = '/api/polyptych/assets/editor/index.html',
  apiBase = '/api/polyptych',
  loadPreset = true,
  className,
  style,
}: PolyptychProps) {
  const [source, fragment] = editorUrl.split('#', 2);
  const [pathname, search] = source.split('?', 2);
  const query = new URLSearchParams(search);
  query.set('pageId', pageId);
  query.set('apiBase', apiBase);
  query.set('loadPreset', String(loadPreset));
  const src = `${pathname}?${query}${fragment === undefined ? '' : `#${fragment}`}`;

  return <iframe title="Polyptych code editor" src={src} className={className}
    style={{ display: 'block', width: '100%', height: 540, border: 0, ...style }} />;
}
