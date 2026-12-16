import { assessIntake, intakeSchema } from '../task-validation/analyst.js';
import { z } from 'zod';
import { selectPlaybooks } from '../context-pack/playbooks.js';
import { inferModulesFromQuery } from '../storage/inference.js';
import { buildContextPack } from '../context-pack/pack.js';
import { buildUnifiedContextPack } from '../context-pack/unified.js';
import { executionIdSchema } from '../execution/types.js';
import { listAgentRuns } from '../execution/runs.js';
import { searchProjectContext } from '../project-context/project-context.js';
import { findExistingCapability } from '../reuse-scan/reuse.js';
import { loadProjectConfig } from '../storage/config.js';
import { affectedSymbols, explainSymbol, symbolPath } from '../symbol-graph/graph.js';
import { getDocumentOutline, getDocumentTree, readDocumentSection } from '../tree-docs/tree-docs.js';
import { checkMemoryPaths, graphInput, traceMemory } from './memory.js';

export const orientInput = z.object({ intake: intakeSchema.optional(), operationId: z.string().uuid().optional(), taskId: executionIdSchema.optional() });
export function orient({ taskId, intake }: z.infer<typeof orientInput>) {
  if (intake) return taskIntake(intake);
  const config = loadProjectConfig();
  const runs = listAgentRuns({ taskId });
  return { project: config.project.name, purpose: config.project.purpose,
    modules: Object.entries(config.modules).map(([module, item]) => ({ module, path: item.path, playbooks: item.playbooks })),
    constraints: config.project.flows, specification: config.specifications.current?.runbook,
    documents: getDocumentTree({ limit: 30 }),
    runs: runs.slice(0, 10).map(({ id, taskId, status, revision, checkpoints }) => ({ id, taskId, status, revision, checkpoints: checkpoints?.length ?? 0 })),
    moreRuns: runs.length > 10, guidance: 'Use checkpoint(runId) to resume. Follow project rules; use CLI for task confirmation, execution transitions, evidence and independent acceptance.' };
}

/** Route a prepared task to existing code and tests without persisting or rewriting its requirements. */
export async function taskIntake(input: z.input<typeof intakeSchema>) {
  const result = assessIntake(input);
  const context = result.contract ? await explore({ question: result.contract.goal, files: result.contract.files, limit: 6 }) : null;
  return { ...result, context };
}

export const exploreInput = z.object({
  mode: z.enum(['map', 'tree', 'outline', 'read', 'pack', 'portal']).default('map'),
  question: z.string().trim().min(1).max(1500).optional(),
  path: z.string().min(1).optional(), section: z.string().min(1).optional(),
  offset: z.number().int().nonnegative().default(0), limit: z.number().int().min(1).max(50).default(10),
  taskId: executionIdSchema.optional(), files: z.array(z.string().min(1)).max(30).default([]),
  types: z.array(z.string().min(1)).max(15).default([]),
  maxTokens: z.number().int().min(500).max(128000).default(4000),
});
export async function explore(input: z.input<typeof exploreInput>) {
  const { mode, question, path, section, offset, limit, files, taskId, types, maxTokens } = exploreInput.parse(input);
  if (mode === 'tree') return getDocumentTree({ path, offset, limit });
  if (mode === 'outline' || mode === 'read') {
    if (!path) throw new Error('Specify a document path.');
    return mode === 'outline' ? getDocumentOutline({ path, offset, limit }) : readDocumentSection({ path, section, offset });
  }
  if (!question) throw new Error('Specify a question.');
  checkMemoryPaths(true);
  if (mode === 'pack') return buildContextPack({ query: question, taskId, files, maxTokens });
  if (mode === 'portal') {
    const portal = loadProjectConfig().integrations.portal;
    if (!portal?.projectKey || !portal.projectName) throw new Error('Portal exploration requires a project binding.');
    return buildUnifiedContextPack({ query: question, intent: '', taskId, files, maximumTokens: maxTokens, topK: limit });
  }
  const { records } = searchProjectContext({ query: question, types, limit });
  const config = loadProjectConfig();
  const modules = inferModulesFromQuery(question, config);
  const rules = selectPlaybooks(modules, question, files, config);
  const { matches } = findExistingCapability(question, modules);
  const isTest = (item: typeof matches[number]) => item.kind === 'test' || /(?:^|\/)(?:tests?|__tests__)\/|\.(?:spec|test)\./i.test(item.path);
  return { rules, records: records.map(({ sources: _sources, ...record }) => record),
    implementations: matches.filter(item => !isTest(item)).slice(0, limit),
    tests: matches.filter(isTest).slice(0, limit),
    guidance: 'Candidates only. Follow record IDs with trace, check original files and tests. Use mode=pack for task instructions.' };
}

export const traceInput = graphInput.partial({ id: true }).extend({
  symbol: z.string().min(1).optional(), to: z.string().min(1).optional(), impact: z.boolean().default(false),
});
export function trace(input: z.input<typeof traceInput>) {
  const { id, symbol, to, impact, limit, depth, includeDrafts } = traceInput.parse(input);
  if (id && !symbol && !to && !impact) return traceMemory({ id, depth, limit, includeDrafts });
  if (!symbol || id || (to && impact)) throw new Error('Specify a memory id or a symbol with optional to OR impact.');
  if (to) return symbolPath({ from: symbol, to, depth });
  const result = impact ? affectedSymbols({ symbol, depth, limit }) : explainSymbol({ symbol, limit });
  if (!result.symbol) return result;
  // File-level association only: a file can implement multiple unrelated requirements.
  const fileMemory = traceMemory({ id: `file:${result.symbol.file}`, depth, limit, includeDrafts });
  return { ...result, fileMemory };
}
