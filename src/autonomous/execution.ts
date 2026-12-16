import { z } from 'zod';
import { getAgentRun, getRunSnapshot, getRunVerificationSnapshot } from '../execution/runs.js';
import { readTaskContract, redactExecutionText, withRunLock, writeExecutionRecord } from '../execution/store.js';
import { checkpointNotesSchema, executionDigestSchema, executionIdSchema, runCheckpointSchema } from '../execution/types.js';
import { reviewChangedFiles } from '../refactor-review/refactor.js';
import { checkMemoryPaths } from './memory.js';
import { getVerificationPlan } from '../verification/verification.js';

export const checkpointInput = z.object({
  runId: executionIdSchema,
  save: checkpointNotesSchema.extend({ expectedRevision: z.number().int().nonnegative(), expectedCodeDigest: executionDigestSchema }).optional(),
  limit: z.number().int().min(1).max(20).default(3),
});

/** Checkpoints advance the existing manifest revision, never its execution state. */
export function checkpoint(input: z.input<typeof checkpointInput>) {
  const { runId, save, limit } = checkpointInput.parse(input);
  const inspect = () => {
    const run = getAgentRun(runId);
    const { codeDigest, taskDigest, headCommit } = getRunSnapshot(runId);
    const history = run.checkpoints ?? [];
    if (save) {
      if (!['implementing', 'verifying'].includes(run.status)) throw new Error('Only implementing or verifying runs accept checkpoints.');
      const { expectedRevision, expectedCodeDigest, ...notes } = save;
      if (expectedRevision !== run.revision || expectedCodeDigest !== codeDigest) throw new Error('Stale revision or code; reload the checkpoint.');
      for (const value of Object.values(notes).flat()) {
        if (redactExecutionText(value) !== value) throw new Error('Remove credentials or workstation paths from checkpoint notes.');
      }
      const at = new Date().toISOString();
      run.revision++;
      run.updatedAt = at;
      history.push(runCheckpointSchema.parse({ ...notes, revision: run.revision, at, taskDigest, codeDigest, headCommit }));
      run.checkpoints = history;
      writeExecutionRecord('agent-runs', runId, run, '', true);
    }
    return { runId, taskId: run.taskId, status: run.status, revision: run.revision, taskDigest, codeDigest, headCommit,
      saved: Boolean(save), count: history.length, truncated: history.length > limit,
      checkpoints: history.slice(-limit).map(item => ({ ...item, current: item.codeDigest === codeDigest && item.taskDigest === taskDigest })) };
  };
  return save ? withRunLock(runId, inspect) : inspect();
}

export const verifyInput = z.object({ taskId: executionIdSchema.optional(), runId: executionIdSchema.optional() });
export function verify({ taskId, runId }: z.infer<typeof verifyInput>) {
  if (runId) {
    const { diff: _diff, ...snapshot } = getRunVerificationSnapshot(runId);
    if (taskId && snapshot.verification.taskId !== taskId) throw new Error('Run belongs to another task.');
    return snapshot;
  }
  if (!taskId) throw new Error('Specify a taskId or runId.');
  checkMemoryPaths(true);
  return getVerificationPlan({ id: taskId });
}

export const reviewInput = z.object({ runId: executionIdSchema });
export function review({ runId }: z.infer<typeof reviewInput>) {
  const { changedFiles, verification, codeDigest, taskDigest } = getRunVerificationSnapshot(runId);
  const task = readTaskContract(verification.taskId);
  if (task.taskDigest !== taskDigest) throw new Error('Task changed during review.');
  const allowed = new Set(task.files.map(file => file.replaceAll('\\', '/').replace(/^\.\//, '')));
  const outsideScope = allowed.size ? changedFiles.filter(path => !allowed.has(path)) : null;
  return { runId, codeDigest, taskDigest, advisoryOnly: true, contract: task.path, criteria: task.acceptanceCriteria,
    changedFiles, scope: !outsideScope ? 'unspecified' : outsideScope.length ? 'deviation' : 'within_files', outsideScope,
    verification, outstanding: verification.checks.filter(check => check.status !== 'passed'),
    refactor: reviewChangedFiles(changedFiles, 'execution snapshot') };
}
