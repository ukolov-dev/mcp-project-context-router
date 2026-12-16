import { describe, expect, it } from 'vitest';
import { coreToolNames, executionToolNames, researchToolNames, backlogToolNames, resolveMcpToolProfile, toolsForProfile } from '../src/mcp/tool-profiles.js';

const allTools = [
  ...coreToolNames,
  ...executionToolNames,
  ...researchToolNames,
  'search_project_context',
  'find_requirements',
  'plan_confluence_publish',
  'apply_confluence_publish',
  'get_confluence_publish_plan',
  'accept_assigned_work',
  'submit_implementation_report',
  'get_backlog',
  'archive_records',
];

describe('MCP tool profiles', () => {
  it.each(['core', 'planning', 'analyst', 'developer', 'admin'] as const)('hides Portal reads without a binding in %s', (profile) => {
    const portalReads = ['get_shared_project_snapshot', 'get_exact_shared_snapshot', 'get_assigned_work', 'get_handoff_bundle'];
    const tools = toolsForProfile(profile, allTools, false);
    expect(tools).toEqual(toolsForProfile(profile, allTools, true).filter(name => !portalReads.includes(name)));
    expect(tools).toContain('get_portal_sync_status');
  });

  it('keeps unbound Portal reads in the full compatibility profile', () => {
    expect(toolsForProfile('full', allTools, false)).toEqual(allTools);
  });

  it('uses a compact core profile by default', () => {
    expect(resolveMcpToolProfile(undefined)).toBe('core');
    expect(toolsForProfile('core', allTools)).toEqual([...coreToolNames]);
  });

  it('adds analyst tools without admin mutation tools', () => {
    const tools = toolsForProfile('analyst', allTools);

    expect(tools).toContain('search_project_context');
    expect(tools).toContain('find_requirements');
    expect(tools).toContain('plan_confluence_publish');
    expect(tools).toContain('apply_confluence_publish');
    expect(tools).not.toContain('archive_records');
  });

  it('adds admin tools without analyst search tools', () => {
    const tools = toolsForProfile('admin', allTools);

    expect(tools).toContain('get_backlog');
    expect(tools).toContain('archive_records');
    expect(tools).not.toContain('search_project_context');
  });

  it('adds typed Portal writeback and execution records to the developer surface', () => {
    const tools = toolsForProfile('developer', allTools);

    expect(tools).toContain('get_shared_project_snapshot');
    expect(tools).toContain('get_assigned_work');
    expect(tools).toContain('accept_assigned_work');
    expect(tools).toContain('submit_implementation_report');
    expect(tools).toEqual(expect.arrayContaining([...executionToolNames]));
    expect(toolsForProfile('core', allTools)).not.toContain('create_agent_run');
    expect(toolsForProfile('admin', allTools)).toEqual(expect.arrayContaining([...executionToolNames]));
    expect(tools).not.toContain('run_task');
    expect(tools).not.toContain('apply_confluence_publish');
    expect(tools).not.toContain('archive_records');
  });

  it('keeps every registered tool in the full compatibility profile', () => {
    expect(toolsForProfile('full', allTools)).toEqual(allTools);
  });

  it('exposes research and backlog in planning without unrelated admin tools', () => {
    expect(resolveMcpToolProfile('planning')).toBe('planning');
    const tools = toolsForProfile('planning', [...allTools, ...backlogToolNames]);
    expect(tools).toEqual(expect.arrayContaining([...researchToolNames, ...backlogToolNames]));
    expect(tools).not.toContain('archive_records');
    expect(toolsForProfile('core', allTools)).not.toContain('create_research');
  });

  it('rejects unknown profile names', () => {
    expect(() => resolveMcpToolProfile('wide')).toThrow('Expected core, planning, analyst, developer, admin, autonomous, or full');
  });
});
