import type { CSSProperties } from 'react';

// export entry and sig

export interface PolyptychProps {
  pageId: string;
  // Root-relative or absolute URL of the built editor's index.html. 
  editorUrl?: string;
  // Root-relative or absolute mount URL of the host's Polyptych API
  apiBase?: string;
  loadPreset?: boolean;
  // fall back to empty main.py still check preset status and host permissions
  className?: string;
  style?: CSSProperties;

}


export default function Polyptych({
  pageId,
  editorUrl = '/api/polyptych/assets/editor/index.html',
  apiBase = '/api/polyptych',
  loadPreset = true,
  className, style }: PolyptychProps) {
  const [source, fragment] = editorUrl.split('#', 2);
  const [pathname, search] = source.split('?', 2);
  const query = new URLSearchParams(search);
  query.set('pageId', pageId);
  query.set('apiBase', apiBase);
  query.set('loadPreset', String(loadPreset));
  const src = `${pathname}?${query}${fragment === undefined ? '' : `#${fragment}`}`;

  return <iframe title="Polyptych code editor" src={src} className={className}
    style={{ display: 'block', ...style }} />;
}
