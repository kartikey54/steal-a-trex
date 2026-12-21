import fs from 'fs';
import path from 'path';

import { getProjectRoot } from './common.ts';


/** Sets `builtAt` in `<project>/.editor/build-stamp.json`, keeping the other fields (the SDK's build times). */
export function writeBuildStamp(projectRoot: string): void {
  const editorDir = path.join(projectRoot, '.editor');
  fs.mkdirSync(editorDir, { recursive: true });
  const stampPath = path.join(editorDir, 'build-stamp.json');
  let previous: Record<string, unknown> = {};
  try {
    const parsed = JSON.parse(fs.readFileSync(stampPath, 'utf8')) as unknown;
    if (typeof parsed === 'object' && parsed !== null) {
      previous = parsed as Record<string, unknown>;
    }
  } catch {
    // First stamp, or an unreadable file — write a fresh one.
  }
  fs.writeFileSync(
    stampPath,
    `${JSON.stringify({ ...previous, builtAt: new Date().toISOString() }, null, 2)}\n`,
    'utf8',
  );
}

// Node sets `import.meta.main` for the file it was asked to run, even through a link. The SDK's CLI bundles this code into its
// own file and sets it to `false` there (`tsup.config.ts`).
if (import.meta.main) {
  writeBuildStamp(getProjectRoot());
}
