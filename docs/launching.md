# Launching agents and listing models

## Workspace-specific catalogs on Windows

Orca 1.4.326 supports `--worktree` on both `agent installed` and `agent models`. The Windows panel uses the selected workspace even for a drive path, since Orca can run its agents in WSL. The worker accepts a catalog target only from its workspace list. Opening the menu loads that workspace’s agents, with a 30-second memory cache. Opening setup loads its model catalog, held in worker memory for up to six hours. Both caches have a 32-entry limit. No per-row query runs during tree rendering. If Orca cannot list agents for a Windows workspace, the terminal remains available. Reopen the menu to retry. Failed requests do not populate the cache.

A direct launch reuses the choice made for this agent and workspace in the current panel. Otherwise it uses Orca’s defaults. Setup can preselect the saved model when the workspace lists it. The usual per-agent storage and refresh behavior below applies on macOS and Linux.

## Agent list (2026-11-19)

- The menu lists the agents returned by `orca agent installed --json` (`src/agents.ts`, `agents.installed` worker request): enabled agents in Settings → Agents, including custom commands, in Orca's order.
- Cached in panel storage (`agents:v1`) and refreshed on startup and on panel focus/look (`reloadOnLook`). Falls back to `DEFAULT_AGENT_IDS` if the CLI is missing or fails.

## Launch

- Workspace Explorer passes free-text arguments as `--flag=value` so a prompt starting with two dashes stays a value.
- `src/launch.ts` runs `orca agent launch --agent --worktree --focus --json` with optional `--model`, `--effort`, `--prompt`, `--surface`. The host API `agent.launch` takes only agent and prompt, which is why the CLI is used.
- `--effort` needs `--model`; the CLI refuses it alone. An empty prompt is left out.
- The `--worktree` selector preserves `identity:` and `folder:` IDs. Other IDs use `id:<id>`.
- Without `--surface` Orca uses the person's Chat | CLI choice for that agent. The plugin cannot read that setting. A row click and `Enter` in the menu search launch without a surface; the flyout buttons and `Enter` in its fields pass `chat` or `terminal` explicitly. Chat is drawn as the primary button by assumption.
- Fast mode has no CLI flag, so the flyout has no Fast toggle.
- `--surface chat` is refused when Orca knows the agent cannot open as a chat (Orca's own picker shows "No chat on this host" for Cursor).
- Historical upstream testing covered a Pi launch with a selected model and low effort. Use a synthetic model such as `example-provider/sample-model` in shared reports. Workspace Explorer tests use simulated launch results and do not start a real agent.

The CLI takes the prompt as a process argument. Local process inspection and diagnostics may reveal it. The launch handler accepts only an explicit successful JSON reply. It discards raw CLI output and process errors on failure, including timeouts. A timeout can occur after a launch, so check the workspace before trying again.

## Model lists

- Model lists come from `orca agent models --agent <id> --json` (new in Orca 1.4.300; `src/catalog/probe.ts`, parser in `src/catalog/parse.ts`): `result.models[]` with `id`, `label`, `isDefault`, `efforts[{value,label}]`, and `defaultEffort`.
- Checked 2026-12-09: Claude, Codex, Pi (`provider/id`), Cursor and Antigravity answer from Orca's cache in about 1 s; `opencode2` and `gemini` answer `does not support --model at launch`, so `orca agent launch --model` is probably refused for them too (not tried).
- Agents that return `ok: false` or no models (e.g. `opencode2`, `gemini`, disabled or unsupported agents) launch without a list; the flyout accepts a typed model id.

## Cache

- Plugin storage, key `models-v3:<agent>`, 6 h, stale-while-revalidate with in-flight dedupe; a refresh is pushed to the panel as `models.updated`. Change the key when the stored shape changes (it was `models-v2:<agent>` before Antigravity effort grouping).
- `last:<agent>` holds the last model and effort. A saved model missing from a fresh list is kept as the chosen one; the flyout still opens scrolled to it when it is listed.
