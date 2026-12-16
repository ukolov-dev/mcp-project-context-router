# Tools and records

Project Context Router is a local stdio MCP server and CLI. Markdown is durable memory; the SQLite index is disposable.

## Autonomous

Set `PROJECT_CONTEXT_TOOL_PROFILE=autonomous` for the MCP server and reconnect. Leave `core` selected for the standard task workflow. The seven tools below replace the default list, not your approval rules.

| Tool | Use it to |
| --- | --- |
| `orient` | Inspect project rules and recent runs. Poll a pending operation with `operationId`. |
| `explore` | Find records, code, tests and documents. Request `mode: "pack"` for a full context pack. |
| `trace` | Follow links from records and files. Symbol results include file-level links, not proof of a function’s purpose. |
| `remember` | Propose a source-linked draft for separate review. |
| `checkpoint` | Resume a recorded run or save progress and next steps against its revision and code digest. |
| `verify` | Inspect planned checks or evidence freshness. This does not run tests. |
| `review` | See changes outside declared files and outstanding checks. This does not approve changes. |

The [homepage example](../index.html#problem) uses illustrative data, not a live server. Create a run and record evidence via CLI or a supporting profile. See [execution and independent acceptance](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/docs/execution.md).

## Tree docs navigation

Follow the project map, choose a document, inspect its outline, then read the needed section. In `autonomous`, use `explore` with `mode` set to `tree`, `outline` or `read`. Other profiles expose the tools below; they do not require an index or module configuration.

| MCP | CLI | Result |
| --- | --- | --- |
| `get_document_tree` | `docs tree [path]` | Directories and Markdown paths |
| `get_document_outline` | `docs outline <path>` | Section IDs and source line ranges |
| `read_document_section` | `docs read <path> --section <id>` | A section with its subsections |

Use IDs returned by the outline. When `truncated` is true, repeat the same request with `offset: nextOffset`. Omit the section to read the document from its beginning. Responses are bounded and detected secrets are redacted. Files must be repository-relative UTF-8 Markdown; hidden/generated/Git-ignored paths and symlinks are excluded. ATX and single-line Setext headings are supported outside fenced code and frontmatter. See the [complete guide](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/docs/tree-docs.md).

## Project files

| Path | Purpose |
| --- | --- |
| `.project-context/project.yaml` | Module routing, source globs, playbooks and verification commands |
| `.project-context/active/` | Durable project records |
| `.project-context/drafts/` | Local reviewable proposals |
| `.project-context/archive/` | Historical records |
| `.project-context/indexes/` | Rebuildable SQLite index and context-pack cache |
| `.agents/skills/` | Optional installed project skills |

Keep indexes, drafts, trash, credentials and private instructions out of published project memory. Review durable records before committing them.

## Ordinary task tools

| MCP tool | What it does |
| --- | --- |
| `get_project_brief` | Repository purpose and configuration |
| `validate_task`, `confirm_task_contract` | Draft and confirm task scope |
| `build_context_pack` | Local records, source files, instructions and commands for a task |
| `find_existing_capability` | Existing implementation candidates |
| `get_verification_plan` | Applicable checks and prior evidence |
| `record_verification_evidence` | Actual check results and environment boundaries |
| `review_diff_for_refactor` | File/module heuristic for the selected diff |
| `finalize_work` | Save the task's latest result |
| `context_doctor` | Local configuration and data diagnostics |

Use `npx project-context --help` and per-command help for CLI arguments. Profiles determine which tools are exposed; see [configuration](configuration.html).

## Choose the right tool

| Need | Tool | When the result is useful |
| --- | --- | --- |
| Prepare for a code change | `build_context_pack` | Scope is correct, warnings are understood, sources and instructions have been read. [Diagram and examples](context-pack.html). |
| Find a particular memory record | `search_project_context` | The record is found and its source, status and links are inspected. This is not a search of every code file. |
| Find an existing implementation | `find_existing_capability` | Candidates have been inspected in source; a matching name does not establish suitability. |
| Combine portal and local context | `retrieve_project_context` | The portal is configured and access, authority, revisions and returned-material limits have been checked. |
| Identify verification work | `get_verification_plan` | Read the plan; the agent then runs checks separately and records evidence. |

Ordinary local work does not need a portal connection. MCP returns material to the agent; its applicability and the implementation result are checked through the [agent workflow](workflow.html).

## The 13 record types

| Group | Types |
| --- | --- |
| Work and planning | `task`, `bug`, `backlog`, `research` |
| Project knowledge | `project`, `decision`, `requirement`, `open_question` |
| Sources | `source`, `source_chunk` |
| Verification and execution | `verification-evidence`, `agent-run`, `acceptance-review` |

Not every type has its own CRUD tool. Generic search can read records; `propose_context_update` offers six knowledge types: project, decision, requirement, open_question, source and source_chunk. Promotion requires review. Task acceptance criteria live in the Task Contract.

Requirement traces use exact record IDs or explicit `task_key` / `task_keys` metadata. A prose mention or prefix match is not a link. Portal work preserves optional source document, revision and task-code fields.

## Search and history

```bash
npx project-context search "CustomerService"
npx project-context pack "Update customer service" --modules app
npx project-context pack "Historical decision" --include-history --include-archive
```

Default packs hide completed workflow history and retired record types. `--include-history` permits history; `--include-archive` also reads archived storage.

The optional `--search-engine fts5` mode is experimental. It requires SQLite compiled with FTS5; it was verified with Node 22.23.2. Node 22.13.0 supports default search and falls back with a warning when FTS5 is unavailable. [Search evaluation](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/docs/search-evaluation.md).

## Optional connections

Context Hub/portal and Confluence require explicit project configuration and credentials. They are separate from local project memory. A local task result does not automatically update portal acceptance. Use the configured profile and the integration's own plan/apply or assignment/report workflow.

Credentials belong in environment variables or supported native stores, not in exported records. Get current command syntax from `npx project-context portal --help` or `npx project-context confluence --help`.

## Symbol relationships: explain, affected, path

In 0.12.0 these CLI and MCP operations use the existing SQLite index:

```bash
npx project-context explain redactSecrets --json
npx project-context affected redactSecrets --depth 2 --json
npx project-context path buildContextPack ensureFreshIndex --json
```

Replace the examples with symbols in your project. Results include declaration, call and import files and line numbers. Disambiguate names with a candidate ID or `file#name`. Coverage is limited to statically resolved TS/JS relationships; a missing edge does not prove independence. [Coverage and limits](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/docs/symbol-graph.md).

## Long MCP operations

Tools run in one serial worker. Index rebuilds leave brief, Tree docs and status requests available. Calls taking over five seconds return `RUNNING`, an `operationId` and `fullResultUri`. Poll `get_operation_result` with that ID until `COMPLETED` or `FAILED`; completed data is in `result`.

Do not resubmit the original call, especially a mutation: it has already been accepted. Cancelling the wait does not cancel execution. Worker failures are not automatically retried. At most eight unfinished operations are accepted; older results are evicted and restarting clears snapshots. `NOT_FOUND` means that the ID is unavailable in this session.

## Summary and full diagnostics

Doctor defaults to status, counts and a few examples. Read `fullResultUri` or call `get_operation_result` with `detail: "full"` for the same complete snapshot. Calling `context_doctor` with `detail: "full"` starts a new complete check. MCP text no longer duplicates the diagnostic JSON.

```bash
npx project-context doctor --full --json
npx project-context lint --full --json
```

Without `--full`, CLI returns a summary but its exit code still reflects every error. Full CLI checks run again. [Operation contract](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/docs/mcp-operations.md).
