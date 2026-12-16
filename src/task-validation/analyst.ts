import { z } from 'zod';
import { executionDigestSchema, executionIdSchema } from '../execution/types.js';
import { redactExecutionText } from '../storage/guards.js';
import { digest, recordsById } from '../storage/source-pins.js';

const line = z.string().trim().min(1).max(1500).regex(/^[^\r\n\0]+$/);
const source = z.object({
  target: z.union([executionIdSchema, z.string().max(512).regex(/^file:[^\r\n\0]+$/)]),
  origin: line.optional(), revision: line.optional(),
}).strict();
const criterion = z.object({ id: executionIdSchema, text: line, checks: z.array(line).max(20).default([]) }).strict();
export const intakeSchema = z.object({
  goal: line.optional(), scope: z.array(line).max(40).default([]), outOfScope: z.array(line).max(40).default([]),
  files: z.array(line).max(30).default([]), questions: z.array(line).max(30).default([]),
  sources: z.array(source).max(20).default([]), criteria: z.array(criterion).max(100).default([]),
}).strict();
export const analystSchema = z.object({
  sources: z.array(source.extend({ digest: executionDigestSchema })).min(1).max(20),
  criteria: z.array(criterion).min(1).max(100),
}).strict();
export type Analyst = z.infer<typeof analystSchema>;

/** Only local, explicit snapshots. An origin label never initiates a network request. */
export function inspectSources(sources: Array<z.infer<typeof source> & { digest?: string }>) {
  const records = sources.every(item => item.target.startsWith('file:')) ? new Map() : recordsById(false);
  return sources.map(item => {
    try {
      const current = digest(item.target, records);
      return { ...item, current, freshness: item.digest && current !== item.digest ? 'stale' as const : 'current' as const };
    } catch { return { ...item, current: null, freshness: 'unavailable' as const }; }
  });
}

const placeholder = /^(?:none|нет|to be confirmed|to be determined|tbd|todo|tba|n\/a|уточнить|не определено|[-—?…])\.*$/i;

function questionsFor(data: z.infer<typeof intakeSchema>) {
  const questions = [...data.questions];
  if (!data.goal || placeholder.test(data.goal)) questions.push('What outcome does the analyst require?');
  if (!data.scope.length || data.scope.some(item => placeholder.test(item))) questions.push('Which behavior is in scope?');
  if (!data.criteria.length) questions.push('What observable outcomes must pass acceptance?');
  if (!data.sources.length) questions.push('Which local file or active record is authoritative?');
  if (new Set(data.sources.map(s => s.target)).size !== data.sources.length) questions.push('Resolve duplicate source references.');
  if (new Set(data.criteria.map(c => c.id)).size !== data.criteria.length) questions.push('Assign distinct criterion IDs.');
  for (const s of data.sources) if (Boolean(s.origin) !== Boolean(s.revision)) questions.push(`Provide both origin and revision for ${s.target}.`);
  for (const c of data.criteria) {
    if (placeholder.test(c.text)) questions.push(`Specify the expected result for ${c.id}.`);
    if (c.checks.some(check => check.includes('`') || placeholder.test(check) || /to be confirmed|нет\.?|none/i.test(check))) questions.push(`Use plain check names for ${c.id}.`);
  }
  return questions;
}

export function assessIntake(input: z.input<typeof intakeSchema>) {
  const data = intakeSchema.parse(input);
  const serialized = JSON.stringify(data);
  if (redactExecutionText(serialized) !== serialized) throw new Error('Remove secrets or workstation paths from analyst input.');
  const questions = questionsFor(data);
  const sources = inspectSources(data.sources);
  for (const s of sources) if (!s.current) questions.push(`Supply an accessible source for ${s.target}.`);
  const manual = data.criteria.filter(c => !c.checks.length).map(c => c.id);
  if (questions.length) return { status: 'NEEDS_CLARIFICATION', questions, sources, manual, contract: null } as const;
  const { goal, scope, files, outOfScope, criteria } = data;
  const analyst = analystSchema.parse({ criteria, sources: sources.map(({ current, freshness: _, ...s }) => ({ ...s, digest: current })) });
  return { status: 'READY_FOR_REVIEW', questions, sources, manual, contract: {
    goal: goal!, scope, outOfScope, files, analyst, acceptanceCriteria: criteria.map(c => c.text),
    testExpectations: [...new Set(criteria.flatMap(c => c.checks))],
  } } as const;
}

export function validateHandoff(data: { goal: string; scope: string[]; files?: string[]; outOfScope: string[];
  analyst: Analyst; acceptanceCriteria: string[]; testExpectations: string[] }) {
  const { goal, scope, outOfScope, files, analyst } = data;
  const result = assessIntake({ goal, scope, outOfScope, files, criteria: analyst.criteria,
    sources: analyst.sources.map(({ digest: _, ...source }) => source) });
  if (!result.contract || result.sources.some((s, i) => s.current !== analyst.sources[i].digest)) {
    throw new Error('Analyst handoff incomplete or stale. Refresh sources and repeat task-intake.');
  }
  if (JSON.stringify(data.acceptanceCriteria) !== JSON.stringify(result.contract.acceptanceCriteria)
    || result.contract.testExpectations.some(check => !data.testExpectations.includes(check))) {
    throw new Error('Analyst criteria or declared checks differ from the contract.');
  }
}
