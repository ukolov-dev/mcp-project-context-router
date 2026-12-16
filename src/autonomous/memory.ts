import { createHash } from 'node:crypto';
import { readFileSync, statSync } from 'node:fs';
import { resolve } from 'node:path';
import { z } from 'zod';
import { assertExecutionPath, checkRecordTree, redactExecutionText, withRunLock } from '../execution/store.js';
import { executionDigestSchema, executionIdSchema } from '../execution/types.js';
import { proposeContextUpdate } from '../project-context/project-context.js';
import { readRecords } from '../storage/markdown.js';
import { repoPaths } from '../storage/repo.js';
import type { ContextRecord } from '../storage/types.js';
import { visiblePath } from '../tree-docs/tree-docs.js';

const relation = z.enum(['defines', 'implements', 'covers', 'describes', 'contradicts', 'supersedes', 'violates', 'changes', 'references', 'verified_by']);
const target = z.union([executionIdSchema, z.string().max(512).regex(/^file:[^\0\r\n]+$/)]);
const link = z.object({ relation, target }).strict();
const storedLink = link.extend({ digest: executionDigestSchema });
export const rememberInput = z.object({
  type: z.enum(['project', 'decision', 'requirement', 'open_question']),
  title: z.string().trim().min(1).max(180), summary: z.string().trim().min(1).max(4000),
  links: z.array(link).min(1).max(20),
});

export function checkMemoryPaths(includeArchive = false) {
  const paths = repoPaths();
  assertExecutionPath(resolve(paths.contextDir, 'project.yaml'));
  checkRecordTree(paths.activeDir);
  checkRecordTree(paths.draftsDir);
  if (includeArchive) checkRecordTree(paths.archiveDir);
}

function recordsById(includeDrafts: boolean) {
  checkMemoryPaths();
  const records = new Map<string, ContextRecord>();
  for (const record of readRecords(false)) {
    if (!includeDrafts && record.path.includes('/drafts/')) continue;
    if (records.has(record.id)) throw new Error(`Ambiguous record ID: ${record.id}`);
    records.set(record.id, record);
  }
  return records;
}

function digest(id: string, records: Map<string, ContextRecord>) {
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

/** Model output remains a draft. Promotion uses the ordinary, separate human review path. */
export function remember(input: z.input<typeof rememberInput>) {
  const { type, title, summary, links } = rememberInput.parse(input);
  for (const value of [title, summary, ...links.map(item => item.target)]) {
    if (redactExecutionText(value) !== value) throw new Error('Remove credentials or workstation paths from memory.');
  }
  return withRunLock('memory', () => {
    checkMemoryPaths(true);
    const records = recordsById(false);
    const pinned = links.map(item => ({ ...item, digest: digest(item.target, records) }));
    return proposeContextUpdate({ type, title, summary, modules: [], tags: ['memory'],
      sourceRefs: links.map(item => item.target), frontmatter: { memory_links: pinned } });
  });
}

type Edge = z.infer<typeof link> & { from: string; source: string; status: string; date?: string; digest?: string; draft: boolean };
function edgesFor(record: ContextRecord, records: Map<string, ContextRecord>): Edge[] {
  const edges: Edge[] = [];
  const fm = record.frontmatter;
  function add(kind: z.infer<typeof relation>, id: unknown, hash?: string) {
    if (typeof id !== 'string' || !target.safeParse(id).success) return;
    if (!id.startsWith('file:') && !records.has(id) && !hash) return;
    edges.push({ from: record.id, relation: kind, target: id, source: record.path, status: record.status,
      date: record.updatedAt ?? record.createdAt, draft: record.path.includes('/drafts/'), digest: hash });
  }
  const parsed = z.array(storedLink).max(20).safeParse(fm.memory_links ?? []);
  if (!parsed.success) throw new Error(`Invalid memory_links in ${record.path}.`);
  const pins = parsed.data;
  for (const item of pins) add(item.relation, item.target, item.digest);
  for (const file of record.files) add('references', `file:${file}`);
  for (const id of Array.isArray(fm.source_refs) ? fm.source_refs : []) {
    if (!pins.some(item => item.target === id)) add('references', id);
  }
  for (const key of ['taskId', 'runId', 'source_id', 'target_id', 'execution_run', 'acceptanceReviewId']) if (fm[key] !== record.id) add('references', fm[key]);
  for (const id of Array.isArray(fm.evidenceIds) ? fm.evidenceIds : []) add('verified_by', id);
  const related = fm.related;
  if (related && typeof related === 'object') {
    for (const values of Object.values(related)) {
      if (Array.isArray(values)) for (const ref of values) add('references', ref);
    }
  }
  return edges;
}

export const graphInput = z.object({
  id: target, depth: z.number().int().min(1).max(5).default(2),
  limit: z.number().int().min(1).max(100).default(25), includeDrafts: z.boolean().default(false),
});

/** Bidirectional traversal, preserving the direction and provenance of each link. */
export function traceMemory(input: z.input<typeof graphInput>) {
  const { id, depth, limit, includeDrafts } = graphInput.parse(input);
  const records = recordsById(includeDrafts);
  const adjacency = new Map<string, Edge[]>();
  for (const record of records.values()) {
    for (const edge of edgesFor(record, records)) {
      for (const key of [edge.from, edge.target]) {
        const row = adjacency.get(key) ?? [];
        row.push(edge);
        adjacency.set(key, row);
      }
    }
  }
  const visited = new Set([id]);
  const queue = [{ key: id, level: 0 }];
  const seen = new Set<Edge>();
  let truncated = false;
  outer: for (const { key, level } of queue) {
    for (const edge of adjacency.get(key) ?? []) {
      if (seen.has(edge)) continue;
      if (seen.size >= limit) { truncated = true; break outer; }
      seen.add(edge);
      const other = edge.from === key ? edge.target : edge.from;
      if (level + 1 < depth && !visited.has(other)) {
        visited.add(other);
        queue.push({ key: other, level: level + 1 });
      }
    }
  }
  const hashes = new Map<string, string>();
  const edges = [...seen].map(edge => {
    if (!edge.digest) return { ...edge, freshness: 'unpinned' };
    try {
      if (!hashes.has(edge.target)) hashes.set(edge.target, digest(edge.target, records));
      return { ...edge, freshness: hashes.get(edge.target) === edge.digest ? 'current' : 'stale' };
    }
    catch { return { ...edge, freshness: 'unavailable' }; }
  });
  return { id, status: records.has(id) || adjacency.has(id) ? 'found' : 'not_found', depth, truncated, edges };
}
