# Install Project Context Router for Codex

This setup connects Project Context Router to the ChatGPT desktop app, Codex
CLI, and the Codex IDE extension through one project-scoped MCP configuration.
Those Codex clients share `config.toml` on the same host.

## Prerequisites

- Node.js 22.13 or newer
- npm and an npm-based project with a committed lockfile
- A local Codex client that supports stdio MCP servers

## 1. Install and initialize the router

Run these commands from the repository that should own the project context:

```bash
npm install --save-dev --save-exact github:ukolov-dev/mcp-project-context-router
npx project-context init --name "Example Project" --module app:src --with-skills
npx project-context index
npx project-context doctor --json
```

Replace the example project name and module mapping. The installed module is
named `mcp-project-context-router`, matching the GitHub repository. Commit and
review the resulting lockfile: it pins
the exact Git commit resolved by npm even though the install command tracks the
repository's default branch.

Review `.project-context/project.yaml` before continuing. The generated config
is intentionally generic and `init` never overwrites an existing file.

`--with-skills` copies the bundled `project-context-workflow` and `context-research`
skills into `.agents/skills/` in this repository. Omit the flag for configuration
only. You can run `npx project-context init --with-skills` later; existing skill
files and project configuration are never replaced, and skipped paths are reported.
Installed copies are project files: npm updates do not update them automatically.
Review differences before replacing a customized copy. Codex discovers skills
from `.agents/skills`; see the official [skills guide](https://learn.chatgpt.com/docs/build-skills).

The workflow skill uses the ordinary task tools in `core`. Research needs a
profile with research tools, such as `planning`; installing skills does not change
the MCP profile or establish a connection. Other clients may require their own
skill discovery location.

## Optional Codex lifecycle hooks

```bash
npx project-context init --with-hooks --with-skills
```

`--with-hooks` creates repository-local `.codex/hooks.json` with `UserPromptSubmit`, `PostToolUse` and `Stop`. Plain `init` installs no lifecycle hooks. Existing hook files and project configuration are preserved and reported in `skipped`; merge the [bundled template](https://github.com/ukolov-dev/mcp-project-context-router/blob/main/templates/client-configs/codex-hooks.json) manually if you already have hooks. Keep the package installed locally and use a Git checkout; commands resolve the repository root even when Codex works in a subdirectory. Standalone exports use their own `hooks/` directory.

Review the commands, trust the project, and review/trust the exact hook definitions in Codex (`/hooks` in the CLI). Restart or reconnect the client as needed. Installation does not grant trust or prove hooks are active; see the official [Codex hooks guide](https://learn.chatgpt.com/docs/hooks).

The prompt hook supplies workflow hints. The tool hook fingerprints staged, unstaged, untracked and deleted files. The Stop hook checks every confirmed task whose declared `files` overlap changes: save fresh `record_verification_evidence`, then call `finalize_work`. All required checks must pass, or the result must explicitly be `partial`/`blocked` with a reason for every unresolved check (`checks[].reason` in evidence or `skippedChecks: [{command, reason}]` in finalization). A bare finalization timestamp is insufficient. New source edits invalidate evidence; reading tools and generated task/evidence/index records do not. Repeated Stop events continue to block missing evidence.

Hooks validate reported evidence; they do not run tests, independently accept work, close tasks, or intercept every possible client operation. `completion: "complete"` still requires an independently accepted execution run. An explained partial result permits a final response without claiming completion. The Git pre-commit check remains a separate `npx project-context hooks install` command.

Hook state is disposable under ignored `.project-context/indexes/hook-state/`; inactive session files expire after seven days. For a storage/configuration error, repair the reported path and retry. Existing installed hook copies/configuration are never silently upgraded; compare them with the bundled template after package updates.

## 2. Add the project-scoped Codex configuration

Create `.codex/config.toml` in the consumer repository and add:

```toml
[mcp_servers.project_context]
command = "node"
args = ["node_modules/mcp-project-context-router/bin/project-context-mcp"]
cwd = ".."
startup_timeout_sec = 20
tool_timeout_sec = 60
env = { PROJECT_CONTEXT_TOOL_PROFILE = "core" }
```

You can copy the same content from
[`templates/client-configs/codex.toml`](../../templates/client-configs/codex.toml).
The relative `cwd = ".."` moves from `.codex/` to the consumer repository root,
so the MCP server reads that repository's `.project-context` data. Do not replace
it with this package repository's absolute path.

Codex loads project-scoped configuration only for a trusted project. Restart the
desktop app or IDE extension after changing the file, or start a new CLI
session.

## 3. Verify the connection

From the consumer repository, verify both the package and Codex connection:

```bash
npx project-context doctor --json
codex mcp list
```

In an interactive Codex session, `/mcp` should show `project_context`. Then ask:

```text
Use project_context to get the project brief and build a context pack for this task.
```

The server should expose the `core` tool profile. Change
`PROJECT_CONTEXT_TOOL_PROFILE` only if the agent needs the `planning`, `developer`,
`analyst`, `admin`, [`autonomous`](../autonomous.md), or `full` surface described in the project README.

## Troubleshooting

- **Compiled MCP server is missing:** remove `node_modules` and reinstall without
  disabling npm lifecycle scripts. Git dependencies run the package's build step.
- **Codex cannot start `node`:** confirm `node --version` is at least 22.13 in the
  environment that launches Codex, not only in an interactive shell.
- **The server sees the wrong project:** keep the config under the consumer
  repository's `.codex/` directory and keep `cwd = ".."`.
- **The server is absent from `/mcp`:** trust the project and restart the active
  Codex client after editing `.codex/config.toml`.

Codex configuration details are documented in the official
[MCP guide](https://learn.chatgpt.com/docs/extend/mcp) and
[configuration guide](https://learn.chatgpt.com/docs/config-file/config-basic).
