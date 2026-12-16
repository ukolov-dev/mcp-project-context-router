import { existsSync, lstatSync, readdirSync } from 'node:fs';
import { isAbsolute, relative, resolve, sep } from 'node:path';
import { repoPaths } from './repo.js';
import { redactSecrets } from './secrets.js';

/** Reject symlink traversal before touching repository data. Missing leaves are allowed for writes. */
export function assertExecutionPath(path: string): void {
  const root = resolve(repoPaths().root);
  const rel = relative(root, resolve(path));
  if (rel === '..' || rel.startsWith(`..${sep}`) || isAbsolute(rel)) throw new Error('Execution path escapes repository boundary.');
  let cursor = root;
  for (const segment of rel.split(sep).filter(Boolean)) {
    cursor = resolve(cursor, segment);
    try {
      if (lstatSync(cursor).isSymbolicLink()) throw new Error(`Execution storage cannot traverse symlink: ${relative(root, cursor)}`);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') return;
      throw error;
    }
  }
}

export function checkRecordTree(path: string): void {
  assertExecutionPath(path);
  if (!existsSync(path)) return;
  for (const entry of readdirSync(path, { withFileTypes: true })) {
    const child = resolve(path, entry.name);
    assertExecutionPath(child);
    if (entry.isDirectory()) checkRecordTree(child);
  }
}

export function redactExecutionText(text: string): string {
  return redactSecrets(text)
    .split(repoPaths().root).join('<repo>')
    .replace(/\/(?:Users|home)\/[^\s'"`<>]+/g, '<local-path>')
    .replace(/[A-Za-z]:\\Users\\[^\s'"`<>]+/g, '<local-path>');
}
