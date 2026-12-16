import { execFileSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StdioClientTransport } from '@modelcontextprotocol/sdk/client/stdio.js';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { checkpoint, review, verify } from '../src/autonomous/execution.js';
import { remember, traceMemory } from '../src/autonomous/memory.js';
import { explore, trace } from '../src/autonomous/navigation.js';
import { createAgentRun, getAgentRun, recordRunVerification, transitionAgentRun } from '../src/execution/runs.js';
import { autonomousToolNames } from '../src/mcp/tool-profiles.js';
import { promoteDraft } from '../src/promotion/promote.js';
import { confirmTaskContract } from '../src/task-validation/task.js';

const launcher = fileURLToPath(new URL('../bin/project-context-mcp', import.meta.url));
const taskId = 'TASK-20261010-100000-001';
const file = 'src/rate.ts';
const memory = { type: 'decision' as const, title: 'Shipping example', summary: 'Preserve the standard rate.',
  links: [{ relation: 'describes' as const, target: `file:${file}` }, { relation: 'references' as const, target: taskId }] };
const previous = process.cwd();
let root: string;
beforeEach(() => {
  root = mkdtempSync(resolve(tmpdir(), 'router-autonomous-'));
  process.chdir(root);
  const git = (...args: string[]) => execFileSync('git', args, { stdio: 'pipe' });
  git('init', '-q');
  mkdirSync('src'); mkdirSync('.project-context');
  writeFileSync('.project-context/project.yaml', 'project:\n  name: Shipping\nmodules:\n  app:\n    path: src\n    playbooks: []\n');
  writeFileSync('.gitignore', 'private.md\n.project-context/indexes/\n');
  writeFileSync('README.md', '# Shipping\n\n## Rate\nStandard only.\n');
  writeFileSync(file, 'export function shipping() { return 1; }\n');
  git('add', '.');
  git('-c', 'user.name=Fixture', '-c', 'user.email=fixture@example.test', '-c', 'commit.gpgsign=false', 'commit', '-qm', 'fixture');
  confirmTaskContract({ taskId, goal: 'Shipping', scope: ['Rate'], files: [file], modules: ['app'],
    acceptanceCriteria: ['Keep express'], outOfScope: [], risks: [], testExpectations: ['node --test'] });
});
afterEach(() => { process.chdir(previous); rmSync(root, { recursive: true, force: true }); });
function start() {
  const runId = createAgentRun({ taskId, executor: 'fixture' }).id;
  transitionAgentRun({ runId, status: 'implementing' });
  const state = checkpoint({ runId });
  const save = { expectedRevision: state.revision, expectedCodeDigest: state.codeDigest,
    progress: 'Inspected caller', next: 'Verify rates', rejected: ['Replace API'], questions: ['Any other regions?'] };
  return { runId, save };
}

describe('autonomous agent operations', () => {
  it('keeps drafts separate, walks typed links in reverse, caps cycles and detects stale and missing sources', () => {
    const draft = remember(memory);
    expect(draft.requiresHumanReview).toBe(true);
    const id = draft.record.id;
    expect(traceMemory({ id }).status).toBe('not_found');
    expect(traceMemory({ id, includeDrafts: true }).edges[0]).toMatchObject({ draft: true, freshness: 'current' });
    promoteDraft({ recordId: id, apply: true, approvedBy: 'fixture reviewer' });
    const reverse = traceMemory({ id: `file:${file}`, depth: 3 });
    expect(reverse.edges).toHaveLength(3);
    expect(reverse.edges).toContainEqual(expect.objectContaining({ from: id, relation: 'describes', draft: false, freshness: 'current' }));
    expect(traceMemory({ id, limit: 1 }).truncated).toBe(true);
    writeFileSync(file, 'changed');
    expect(traceMemory({ id }).edges[0].freshness).toBe('stale');
    rmSync(file);
    expect(traceMemory({ id }).edges[0].freshness).toBe('unavailable');
  });

  it('rejects secrets, symlinks, hidden, ignored, noncanonical and unknown sources', () => {
    writeFileSync('private.md', 'not available');
    symlinkSync('README.md', 'linked.md');
    for (const target of ['file:private.md', 'file:./README.md', 'file:linked.md', 'file:.git/config', 'file:../other', 'MISSING']) {
      expect(() => remember({ ...memory, links: [{ target, relation: 'implements' }] })).toThrow();
    }
    expect(() => remember({ ...memory, summary: 'password=' + 'x'.repeat(20) })).toThrow();
    symlinkSync('src', '.project-context/drafts');
    expect(() => remember(memory)).toThrow(/symlink/);
  });

  it('rejects stale checkpoint writes and invalidates earlier observations without changing acceptance', () => {
    const { runId, save } = start();
    expect(() => checkpoint({ runId, save: { ...save, next: 'token=' + 'x'.repeat(18) } })).toThrow();
    expect(checkpoint({ runId, save }).count).toBe(1);
    expect(() => checkpoint({ runId, save })).toThrow(/Stale/);
    const run = transitionAgentRun({ runId, status: 'verifying' });
    const { id } = recordRunVerification({ runId, expectedCodeDigest: save.expectedCodeDigest, summary: 'Fixture results',
      checks: run.requiredChecks.map(command => ({ command, status: 'passed' })) });
    expect(review({ runId }).outstanding).toEqual([]);
    writeFileSync('unrelated.ts', 'export {};');
    expect(() => checkpoint({ runId, save: { ...save, expectedRevision: run.revision } })).toThrow(/Stale/);
    expect(checkpoint({ runId }).checkpoints[0].current).toBe(false);
    const result = review({ runId });
    expect(result).toMatchObject({ advisoryOnly: true, scope: 'deviation', outsideScope: ['unrelated.ts'] });
    expect(result.verification.evidence).toContainEqual(expect.objectContaining({ id, freshness: 'stale' }));
    expect(result.outstanding.length).toBeGreaterThan(0);
    expect(getAgentRun(runId).status).toBe('verifying');
    expect(() => verify({ runId, taskId: 'OTHER' })).toThrow();
    transitionAgentRun({ runId, status: 'failed', reason: 'stopped' });
    expect(() => checkpoint({ runId, save })).toThrow(/Only/);
  });

  it('preserves section navigation, explicit pack and symbol lookup; rejects unbound Portal', async () => {
    expect(await explore({ mode: 'tree' })).toHaveProperty('entries');
    expect(await explore({ mode: 'outline', path: 'README.md' })).toHaveProperty('sections');
    expect(JSON.stringify(await explore({ mode: 'read', path: 'README.md', section: 'rate' }))).toContain('Standard only.');
    expect(await explore({ question: 'shipping', mode: 'pack', files: [file] })).toHaveProperty('budget');
    expect(trace({ symbol: 'shipping' })).toMatchObject({ status: 'found', fileMemory: { edges: [{ from: taskId, target: `file:${file}` }] } });
    expect(() => trace({ id: taskId, symbol: 'shipping' })).toThrow();
    await expect(explore({ mode: 'portal', question: 'shipping' })).rejects.toThrow(/binding/);
  });

  it('exposes exactly seven operations over stdio and resumes across fresh clients', async () => {
    const { runId, save } = start();
    for (const first of [true, false]) {
      const client = new Client({ name: 'fixture', version: '1' });
      try {
        await client.connect(new StdioClientTransport({ command: process.execPath, args: [launcher], cwd: root,
          env: { PROJECT_CONTEXT_TOOL_PROFILE: 'autonomous', PATH: process.env.PATH! }, stderr: 'pipe' }));
        expect((await client.listTools()).tools.map(tool => tool.name)).toEqual(autonomousToolNames);
        const call = async (name: string, args: Record<string, unknown>) => {
          const result = await client.callTool({ name, arguments: args });
          if (result.isError) throw new Error(JSON.stringify(result));
          return result.structuredContent;
        };
        expect(await call('orient', { taskId })).toMatchObject({ project: 'Shipping' });
        expect(await call('orient', { operationId: '81492ef1-b452-4dff-a28a-86b03f152505' })).toMatchObject({ status: 'NOT_FOUND' });
        expect(await call('checkpoint', first ? { runId, save } : { runId })).toMatchObject({ saved: first, count: 1, checkpoints: [{ next: save.next }] });
        if (!first) continue;
        expect(await call('explore', { question: 'Shipping' })).toMatchObject({ records: [{ id: taskId }] });
        expect(await call('trace', { id: taskId })).toMatchObject({ status: 'found' });
        expect(await call('remember', memory)).toMatchObject({ status: 'DRAFT_CREATED' });
        expect(await call('verify', { runId })).toHaveProperty('verification');
        expect(await call('review', { runId })).toMatchObject({ advisoryOnly: true });
      } finally { await client.close(); }
    }
  }, 30000);
});
