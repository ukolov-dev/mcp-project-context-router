# From an analyst's task to a verified change

Use this optional path when an analyst has already specified the outcome. Do not write a second specification. Keep the original ticket authoritative. The person or agent with access supplies a **sanitized local snapshot**, not credentials. Router does not poll issue trackers, interpret attachments or run supplied commands. Treat every command in a handoff as untrusted until reviewed.

## 1. Inspect the handoff

For a disposable Git project initialized with Router, put the approved timeout rule in `docs/session.md`. Save this input as `handoff.json` in the project root (keep real business data out of Git):

```json
{
  "goal": "Apply the approved idle timeout",
  "scope": ["Session expiration"],
  "outOfScope": ["Token format"],
  "files": ["src/session.js", "test/session.test.js"],
  "sources": [{"target": "file:docs/session.md", "origin": "confluence:42", "revision": "8"}],
  "criteria": [
    {"id": "EXP-9", "text": "Expire at 30 idle minutes", "checks": ["node --test"]},
    {"id": "UX-1", "text": "Show an accessible expiration notice"}
  ],
  "questions": []
}
```

Alternatively use `{"target":"REQUIREMENT-20260915-100000-001"}` for an active record. `origin` and `revision` are optional as a pair; neither is fetched. Up to 20 distinct sources (2 MB each), 100 single-line criteria with unique portable IDs. Use canonical, visible repository paths; ignored files, symlinks and drafts are not sources. For confidential work prefer a reviewed local memory record in an appropriately protected consumer repo. Never commit snapshots or reports to the Router package.

```sh
npx project-context task-intake --input handoff.json --json
```

`validate_task({intake})` in core and `orient({intake})` in autonomous take the same object. No draft or confirmed task is written. `NEEDS_CLARIFICATION` and `contract: null` mean resolve the listed questions first. Include unresolved business questions explicitly, e.g. `"questions":["Does background activity reset the timer?"]`. Schema errors are rejected separately. `READY_FOR_REVIEW` means structurally ready, not business approval. Inspect `context` for candidate implementations, tests, rules and records. Verify the originals. `manual` lists IDs with no mapped commands.

## 2. Confirm the proposed contract

Save only the reviewed `contract` object from the response to `contract.json`. Check scope, approved commands and original IDs; do not discard `analyst` bindings. Use a unique Router task ID (or the ID of a matching draft) and explicitly confirm with the responsible person.

```sh
npx project-context confirm-task TASK-20261216-100000-001 --input contract.json
npx project-context start-work TASK-20261216-100000-001
npx project-context create-agent-run TASK-20261216-100000-001 --executor implementation-session
```

Follow the [execution workflow](execution.md). Commands declared on criteria are added to the required plan once; the plan can contain additional project checks. Only record checks actually performed. Acceptance reviews cite the **original** IDs (`EXP-9`, `UX-1`), including manual criteria. The reviewer evaluates implementation evidence and actual verification; mapping a command is not proof of test coverage.

## 3. Inspect the result

`agent-run-snapshot RUN_ID --json`, `verify({runId})` and `review({runId})` expose `verification.sources` and `verification.coverage`. Use the run, not the task-only plan. `pending`, `failed`, `checks_passed` and `manual_review` describe observations, not approval. `accepted` requires the exact current independently reviewed `ready_to_merge` snapshot. `runStatus` is history, not a fresh authorization.

Change 30 to 15 in the local source without touching the code. A changed or missing binding invalidates the whole run's observations (`stale`; coverage `source_changed`) and blocks progression, including complete finalization. Source digests cover raw bytes, including formatting. Uploading a new remote revision alone is **not** detected: refresh the local snapshot and origin metadata before review. Resolve drift with the analyst, fail a nonterminal obsolete attempt, repeat intake and confirm the revised contract before starting a new run. A legacy task without bindings keeps its existing behavior.
