export type McpToolProfile = 'core' | 'planning' | 'analyst' | 'developer' | 'admin' | 'full' | 'autonomous';

export const autonomousToolNames = ['orient', 'explore', 'trace', 'remember', 'checkpoint', 'verify', 'review'] as const;

export const portalBoundToolNames = [
  'get_shared_project_snapshot', 'get_exact_shared_snapshot', 'get_assigned_work', 'get_handoff_bundle',
] as const;

export const coreToolNames = [
  'get_operation_result',
  'get_project_brief',
  ...portalBoundToolNames,
  'get_portal_sync_status',
  'validate_task',
  'confirm_task_contract',
  'explain', 'affected', 'path',
  'get_document_tree',
  'get_document_outline',
  'read_document_section',
  'build_context_pack',
  'retrieve_project_context',
  'pick_next_task',
  'get_verification_plan',
  'record_verification_evidence',
  'context_doctor',
  'get_project_snapshot',
  'find_existing_capability',
  'review_diff_for_refactor',
  'finalize_work',
] as const;

export const executionToolNames = [
  'create_agent_run',
  'get_agent_run',
  'list_agent_runs',
  'get_agent_run_snapshot',
  'transition_agent_run',
  'record_run_verification',
  'build_acceptance_review_bundle',
  'record_acceptance_review',
  'get_acceptance_review',
] as const;

export const researchToolNames = [
  'create_research', 'list_research', 'get_research',
  'append_research_entry', 'transition_research', 'research_to_backlog',
] as const;

export const backlogToolNames = [
  'get_backlog', 'get_backlog_dependency_graph', 'task_from_backlog',
  'propose_backlog_item', 'confirm_backlog_item', 'transition_backlog_item', 'spec_to_backlog',
] as const;

const developerToolNames = [
  'accept_assigned_work',
  'submit_implementation_report',
  ...executionToolNames,
] as const;

const analystToolNames = [
  ...researchToolNames,
  'search_project_context',
  'get_decisions',
  'build_project_context_pack',
  'propose_context_update',
  'find_requirements',
  'find_source_chunks',
  'get_open_questions',
  'get_conflicts',
  'trace_requirement',
  'build_analyst_context_pack',
  'analyst_delta_to_backlog',
  'propose_analyst_source',
  'import_rp_database',
  'plan_confluence_publish',
  'apply_confluence_publish',
  'get_confluence_publish_plan',
] as const;

const adminToolNames = [
  ...executionToolNames,
  ...backlogToolNames,
  ...researchToolNames,
  'list_verification_evidence',
  'promote_draft',
  'promote_drafts_batch',
  'current_truth',
  'find_existing_capabilities',
  'propose_cleanup',
  'archive_records',
  'record_decision',
] as const;

const profileTools: Record<Exclude<McpToolProfile, 'full'>, ReadonlySet<string>> = {
  autonomous: new Set(autonomousToolNames),
  core: new Set(coreToolNames),
  planning: new Set([...coreToolNames, ...backlogToolNames, ...researchToolNames]),
  analyst: new Set([...coreToolNames, ...analystToolNames]),
  developer: new Set([...coreToolNames, ...developerToolNames]),
  admin: new Set([...coreToolNames, ...adminToolNames]),
};

export function resolveMcpToolProfile(
  value = process.env.PROJECT_CONTEXT_TOOL_PROFILE ?? process.env.PPM_CONTEXT_TOOL_PROFILE,
): McpToolProfile {
  const profile = value?.trim().toLowerCase() || 'core';
  if (profile === 'autonomous' || profile === 'planning' || profile === 'core' || profile === 'analyst' || profile === 'developer' || profile === 'admin' || profile === 'full') {
    return profile;
  }
  throw new Error(`Unsupported PROJECT_CONTEXT_TOOL_PROFILE: ${value}. Expected core, planning, analyst, developer, admin, autonomous, or full.`);
}

export function toolEnabledForProfile(profile: McpToolProfile, toolName: string, portalConfigured = true): boolean {
  return profile === 'full' || (profileTools[profile].has(toolName)
    && (portalConfigured || !portalBoundToolNames.some(name => name === toolName)));
}

export function toolsForProfile(profile: McpToolProfile, allToolNames: Iterable<string>, portalConfigured = true): string[] {
  return [...allToolNames].filter((name) => toolEnabledForProfile(profile, name, portalConfigured));
}
