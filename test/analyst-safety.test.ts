import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  buildAnalystContextPack,
  findRequirements,
  findSourceChunks,
  getConflicts,
  getOpenQuestions,
  traceRequirement,
} from '../src/project-context/analytics.js';
import { proposeAnalystSource } from '../src/project-context/rp-import.js';
import * as markdown from '../src/storage/markdown.js';
import type { ProjectContextSearchResult } from '../src/project-context/project-context.js';

let previous: string;
let root: string;
const secret = 'sensitive-value-'.repeat(3);

beforeEach(() => {
  previous = process.cwd();
  root = mkdtempSync(resolve(tmpdir(), 'router-analyst-safety-'));
  process.chdir(root);
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-01-02T10:00:00Z'));
  mkdirSync(resolve(root, '.project-context'), { recursive: true });
  writeFileSync(resolve(root, '.project-context/project.yaml'), 'project:\n  name: Analyst safety\nmodules:\n  docs:\n    path: docs\ncommands: {}\n');
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
  process.chdir(previous);
  rmSync(root, { recursive: true, force: true });
});

function record(id: string, type: string, fields: Record<string, unknown> = {}) {
  const path = resolve(root, `.project-context/active/records/${id}.md`);
  markdown.writeMarkdown(path, {
    id, type, title: 'Routing evidence', status: 'active', modules: [], ...fields,
  }, `Routing evidence.\npassword: ${secret}\nSafe source details.`);
  return path;
}

it('returns matching records and their sources through both analyst search interfaces', async () => {
  const cli = fileURLToPath(new URL('../bin/project-context', import.meta.url));
  const mcp = fileURLToPath(new URL('../bin/project-context-mcp', import.meta.url));
  const client = new Client({ name: 'analyst-search-test', version: '1' });
  const check = async (command: string, query: string, expectedIds: string[], cliArgs: string[] = [], mcpArgs = {}) => {
    const result: ProjectContextSearchResult = JSON.parse(execFileSync(process.execPath, [cli, command, query, ...cliArgs, '--json'], {
      cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'pipe'],
    }));
    expect(result.records.map(record => record.id)).toEqual(expectedIds);
    expect(result.sources.map(source => source.id)).toEqual(expectedIds);
    const response = await client.callTool({ name: command.replaceAll('-', '_'), arguments: { query, ...mcpArgs } });
    expect(response.isError).not.toBe(true);
    expect(response.structuredContent).toMatchObject(result);
  };

  const ids = ['B-AMBER', 'B-FERN', 'C-FERN', 'D-CEDAR'];
  record(ids[0], 'decision', { title: 'Use C#' });
  record(ids[1], 'decision', { title: 'Use C and avoid the aliases XC# and XC++' });
  record(ids[2], 'decision');
  record(ids[3], 'decision', { title: 'Use C++' });
  try {
    await client.connect(new StdioClientTransport({
      command: process.execPath, args: [mcp], cwd: root, stderr: 'pipe',
      env: { ...process.env, PROJECT_CONTEXT_TOOL_PROFILE: 'analyst' } as Record<string, string>,
    }));
    for (const command of ['search-project-context', 'get-decisions']) {
      await check(command, 'missingword', []);
      await check(command, 'amb', [ids[0]]);
      await check(command, 'C', [ids[1]]);
      await check(command, 'c#', [ids[0]]);
      await check(command, 'C++', [ids[3]]);
      await check(command, '!', []);
      await check(command, '   ', ids);
    }
    record('A-OLDER', 'decision', { status: 'superseded' });
    await check('get-decisions', '', ids);
    await check('get-decisions', '', ['A-OLDER', ...ids], ['--include-superseded'], { includeSuperseded: true });
    await check('get-decisions', '', ids, ['--statuses', 'active', '--include-superseded'], { statuses: ['active'], includeSuperseded: true });
    await check('get-decisions', '', [ids[0]], ['--statuses', 'active,superseded', '--limit', '1'], { statuses: ['active', 'superseded'], limit: 1 });
  } finally { await client.close(); }
}, 30_000);

describe('analyst excerpt safety', () => {
  it.each([
    ['requirements', 'requirement', () => findRequirements({ query: 'routing' })],
    ['source chunks', 'source_chunk', () => findSourceChunks({ query: 'routing' })],
    ['open questions', 'open_question', () => getOpenQuestions({ query: 'routing' })],
    ['conflicts', 'open_question', () => getConflicts({ query: 'routing' })],
  ] as const)('redacts secrets from %s before shortening the excerpt', (_name, type, search) => {
    const path = record('RECORD', type, { question_kind: 'conflict' });

    const result = search();

    expect(result.records).toHaveLength(1);
    expect(result.records[0].excerpt).toContain('[REDACTED: secret-like assignment]');
    expect(JSON.stringify(result)).not.toContain(secret);
    expect(readFileSync(path, 'utf8')).toContain(secret);
  });

  it('redacts linked trace records and analyst packs through the shared excerpt helper', () => {
    record('REQ', 'requirement', { requirement_key: 'REQ-1', source_ids: ['SRC-1'], chunk_ids: ['CHUNK-1'], task_keys: ['TASK-1'] });
    record('SOURCE', 'source', { source_id: 'SRC-1' });
    record('CHUNK', 'source_chunk', { source_id: 'SRC-1', chunk_id: 'CHUNK-1' });
    record('TASK-1', 'task');
    record('DECISION', 'decision');

    const trace = traceRequirement({ requirementKey: 'REQ-1' });
    const pack = buildAnalystContextPack({ query: 'routing' });

    expect(trace.traces[0].sources).toHaveLength(1);
    expect(trace.traces[0].chunks).toHaveLength(1);
    expect(trace.traces[0].tasks).toHaveLength(1);
    expect(pack.decisions).toHaveLength(1);
    expect(JSON.stringify([trace, pack])).not.toContain(secret);
  });
});

describe('analyst source draft safety', () => {
  it('keeps distinct sources that previously mapped to the same draft path', () => {
    mkdirSync(resolve(root, 'docs'), { recursive: true });
    markdown.writeMarkdown(resolve(root, 'docs/input.md'), {}, 'Input document.');
    const first = proposeAnalystSource({ sourceId: 'SRC-0', title: 'First source', summary: 'First summary.', sourcePath: 'docs/input.md', apply: true });
    const firstText = readFileSync(resolve(root, first.record.path), 'utf8');

    const second = proposeAnalystSource({ sourceId: 'SRC-84', title: 'Second source', summary: 'Second summary.', sourcePath: 'docs/input.md', apply: true });

    expect(second.record.id).not.toBe(first.record.id);
    expect(second.record.path).not.toBe(first.record.path);
    expect(readFileSync(resolve(root, first.record.path), 'utf8')).toBe(firstText);
    expect(markdown.parseRecord(resolve(root, first.record.path)).frontmatter.source_id).toBe('SRC-0');
    expect(markdown.parseRecord(resolve(root, second.record.path)).frontmatter.source_id).toBe('SRC-84');
  });

  it('creates a source without the optional sourcePath and preserves earlier proposals', () => {
    const input = { sourceId: 'LOGICAL-SOURCE', title: 'Incoming source', summary: 'Review this document.', apply: true };
    const first = proposeAnalystSource(input);
    const firstText = readFileSync(resolve(root, first.record.path), 'utf8');

    const second = proposeAnalystSource({ ...input, summary: 'A different proposal.' });

    expect(second.record.id).not.toBe(first.record.id);
    expect(readFileSync(resolve(root, first.record.path), 'utf8')).toBe(firstText);
    expect(markdown.parseRecord(resolve(root, second.record.path))).toMatchObject({ files: [], frontmatter: { source_id: 'LOGICAL-SOURCE' } });
    expect(markdown.parseRecord(resolve(root, second.record.path)).frontmatter).not.toHaveProperty('source_path');
  });

  it('rejects a raced destination instead of overwriting the existing draft', () => {
    mkdirSync(resolve(root, 'docs'), { recursive: true });
    markdown.writeMarkdown(resolve(root, 'docs/input.md'), {}, 'Input document.');
    const input = { title: 'Incoming source', summary: 'Keep this proposal.', sourcePath: 'docs/input.md', apply: true };
    const first = proposeAnalystSource(input);
    const firstText = readFileSync(resolve(root, first.record.path), 'utf8');
    vi.spyOn(markdown, 'nextRecordId').mockReturnValue(first.record.id);

    expect(() => proposeAnalystSource({ ...input, summary: 'Do not overwrite.' })).toThrow();

    expect(readFileSync(resolve(root, first.record.path), 'utf8')).toBe(firstText);
  });

  it('rejects a symlinked source directory before writing outside the repository', () => {
    const external = mkdtempSync(resolve(tmpdir(), 'router-analyst-external-'));
    const link = resolve(root, '.project-context/drafts/sources');
    mkdirSync(resolve(link, '..'), { recursive: true });
    symlinkSync(external, link, 'dir');
    try {
      expect(() => proposeAnalystSource({ title: 'Incoming source', summary: 'Keep this inside the repository.', apply: true })).toThrow(/symlink/i);

      expect(readdirSync(external)).toEqual([]);
      expect(lstatSync(link).isSymbolicLink()).toBe(true);
    } finally {
      rmSync(external, { recursive: true, force: true });
    }
  });
});
