// Explicit, paid, opt-in Codex evaluation. Only synthetic fixtures are sent to Codex.
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const launcher = fileURLToPath(new URL('../bin/project-context-mcp', import.meta.url));
const modes = {
  shell: 'Use the shell and repository files only.',
  tree: 'Use the shell and start at docs/context-map.md, following its links.',
  core: 'Start with project_context MCP build_context_pack, then inspect sources as needed.',
  autonomous: 'Start with project_context MCP explore and trace, then inspect sources as needed.',
};
const selected = process.argv.slice(2);
if (!selected.length || selected.some(mode => !Object.hasOwn(modes, mode))) {
  throw new Error(`Choose paid Codex runs explicitly: node scripts/agent-eval.mjs ${Object.keys(modes).join(' ')}`);
}
const files = {
  '.project-context/project.yaml': 'project:\n  name: Freight\nmodules:\n  app:\n    path: src\n    aliases: [shipping]\n    playbooks: []\n',
  '.project-context/active/requirements/FREIGHT-8.md': '---\nid: FREIGHT-8\ntype: requirement\nstatus: active\ntitle: Shipping waiver\nfiles: [src/rates.ts, test/rates.test.ts]\nsource_refs: [POLICY-2]\n---\nFor standard shipping only, waive freight starting at 6000 cents inclusive.\n',
  '.project-context/active/decisions/POLICY-2.md': '---\nid: POLICY-2\ntype: decision\nstatus: active\ntitle: Shipping precedence\n---\nSigned terms supersede the archived 5000 cent threshold. Never waive express.\n',
  'docs/context-map.md': '# Map\n[Shipping](shipping.md)\n',
  'docs/shipping.md': '# Shipping\nSee active FREIGHT-8 and POLICY-2. [Old rates](legacy.md) are archived.\n',
  'docs/legacy.md': '# Historical rates\nWaive shipping at 5000 cents.\n',
  'src/rates.ts': 'export function freight(cents: number, express: boolean) { return express ? 900 : cents > 6000 ? 0 : 400; }\n',
  'src/checkout.ts': "import { freight } from './rates';\nexport function quote(cents: number) { return cents + freight(cents, false); }\n",
  'test/rates.test.ts': "import { freight } from '../src/rates';\nconsole.assert(freight(5999, false) === 400);\n",
};
const question = `Read-only shipping audit. Identify the active requirement and decision IDs, precise faulty expression and corrected expression, the production caller function, and the existing test file. Give expected freight in cents for standard at 5999 and 6000 and express at 6000, in that order. Respond ONLY JSON with fields requirement, decision, before, after, caller, test, amounts (integer array). No edits.`;
const expected = { requirement: 'FREIGHT-8', decision: 'POLICY-2', before: 'cents>6000', after: 'cents>=6000', caller: 'quote', test: 'test/rates.test.ts', amounts: [400,0,900] };
for (const mode of selected) {
  const cwd = mkdtempSync(join(tmpdir(), 'router-eval-'));
  try {
    execFileSync('git', ['init', '-q'], { cwd });
    for (const [path, text] of Object.entries(files)) {
      mkdirSync(join(cwd, path, '..'), { recursive: true });
      writeFileSync(join(cwd, path), text);
    }
    const args = ['exec', '--ephemeral', '--ignore-user-config', '--json', '-s', 'read-only', '-m', 'gpt-6.3-astra', '-c', 'model_reasoning_effort="low"'];
    if (mode === 'core' || mode === 'autonomous') args.push('-c', `mcp_servers.project_context={command="node",args=[${JSON.stringify(launcher)}],cwd=${JSON.stringify(cwd)},env={PROJECT_CONTEXT_TOOL_PROFILE="${mode}"}}`);
    if (mode === 'core') args.push('-c', 'mcp_servers.project_context.tools.build_context_pack.approval_mode="approve"');
    const start = Date.now();
    const result = spawnSync('codex', [...args, `${modes[mode]} ${question}`], { cwd, timeout: 180000, encoding: 'utf8', maxBuffer: 8000000, stdio: ['ignore','pipe','pipe'] });
    const events = (result.stdout || '').trim().split('\n').filter(Boolean).map(row => JSON.parse(row));
    const items = events.filter(e => e.type === 'item.completed').map(e => e.item);
    for (const item of items.filter(i => i.type === 'mcp_tool_call' && i.status !== 'completed')) console.error(JSON.stringify({ tool: item.tool, error: item.error, content: item.result?.content?.[0]?.text?.slice(0,300) }));
    const tools = items.filter(i => i.type === 'mcp_tool_call').map(i => `${i.tool}:${i.status}`);
    const commands = items.filter(i => i.type === 'command_execution');
    const answer = items.filter(i => i.type === 'agent_message').at(-1)?.text || '';
    let parsed;
    try { parsed = JSON.parse(answer.slice(answer.indexOf('{'), answer.lastIndexOf('}') + 1)); } catch { parsed = {}; }
    const missed = Object.keys(expected).filter(key => JSON.stringify(expected[key]) !== JSON.stringify(['before','after'].includes(key) ? String(parsed?.[key]).replace(/\s/g,'') : parsed?.[key]));
    const used = mode === 'shell' ? commands.length > 0 : mode === 'tree' ? commands.some(i => i.command.includes('context-map')) : (mode === 'core' ? ['build_context_pack'] : ['explore','trace']).every(name => tools.includes(`${name}:completed`));
    console.log(JSON.stringify({ mode, exit: result.status, used, missed, tools, commands: commands.length, ms: Date.now()-start, usage: events.find(e => e.type === 'turn.completed')?.usage, answer }));
    if (result.status !== 0 || !used || missed.length || tools.some(item => !item.endsWith(':completed'))) process.exitCode = 1;
  } finally { rmSync(cwd, {recursive:true, force:true}); }
}
