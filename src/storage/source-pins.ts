import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { assertExecutionPath, checkRecordTree } from './guards.js';
import { readRecords } from './markdown.js';
import { repoPaths } from './repo.js';
import type { ContextRecord } from './types.js';
import { visiblePath } from '../tree-docs/tree-docs.js';

export function checkMemoryPaths(includeArchive = false) {
  const paths = repoPaths();
  assertExecutionPath(resolve(paths.contextDir, 'project.yaml'));
  checkRecordTree(paths.activeDir);
  checkRecordTree(paths.draftsDir);
  if (includeArchive) checkRecordTree(paths.archiveDir);
}

export function recordsById(includeDrafts: boolean) {
  checkMemoryPaths();
  const records = new Map<string, ContextRecord>();
  for (const record of readRecords(false)) {
    if (!includeDrafts && record.path.includes('/drafts/')) continue;
    if (records.has(record.id)) throw new Error(`Ambiguous record ID: ${record.id}`);
    records.set(record.id, record);
  }
  return records;
}

export function digest(id: string, records: Map<string, ContextRecord>) {
  let absolute: string;
  if (id.startsWith('file:')) {
    const path = id.slice(5);
    const visible = visiblePath(path, 'file');
    if (visible.path !== path) throw new Error('Expected canonical repository file path.');
    absolute = visible.absolutePath;
  } else {
    const record = records.get(id);
    if (!record) throw new Error('Unknown record target.');
    absolute = resolve(repoPaths().root, record.path);
  }
  if (statSync(absolute).size > 2_000_000) throw new Error('Link target exceeds 2 MB.');
  return createHash('sha256').update(readFileSync(absolute)).digest('hex');
}
