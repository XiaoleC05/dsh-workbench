---
description: "The Session harness profile layer for users who choose a harness and a model per Session: the harness binding plus Antigravity, Grok Build, OpenCode, Kimi Code, ZCode, Claude Code, and Codex engines."
kind: "package-bundle"
---

# dsh-harness-bundle

English | [中文](README.zh.md)

## Summary

Install this bundle into a profile to choose a harness and a model for each new Session and keep both for the whole Session. It mounts [`dsh-harness`](../harness/README.md), which locks every Session's model after its first message, five [ACP engine](../harness-engine-acp/README.md) rows (Antigravity `agy acp`, Grok Build `grok agent stdio`, OpenCode `opencode acp`, Kimi Code `kimi acp`, and ZCode through the third-party `acp-extension-zcode` adapter), a [Claude Code](../harness-engine-claude/README.md) row (`claude -p` stream-json), and a [Codex](../harness-engine-codex/README.md) row (`codex app-server --stdio`). Standard and other agent presets keep their tools; each engine's models appear in the model selector, and the session header shows the active route. Each engine CLI keeps its own sign-in and settings.

## Table of Contents

- [Use this package](#use-this-package)
- [Understand the implementation](#understand-the-implementation)
- [Further Exploration](#further-exploration)
- [Model Experience](#model-experience)
- [Known Limitations and Deferred Work](#known-limitations-and-deferred-work)
- [Dev Note](#dev-note)

-----

<a id="use-this-package"></a>
## Use this package

Add the bundle to the profile's `dsh.profile.bundles`, or load its patch as an overlay. The layer inserts these rows:

| Row id | Plugin | Role |
|---|---|---|
| `harness` | `dsh-harness` | Binding, lock, and engine routes |
| `harness-engine-antigravity` | `dsh-harness-engine-acp` | `agy acp`; model and effort through the `model` and `thought_level` ACP options |
| `harness-engine-grok-build` | `dsh-harness-engine-acp` | `grok agent stdio`; model through `-m`, effort through the runtime ACP `reasoning_effort` option, sign-in method `grok.com` |
| `harness-engine-opencode` | `dsh-harness-engine-acp` | `opencode acp`; model through the ACP `model` option only, sign in with `opencode auth login`, resume via `load` |
| `harness-engine-kimi-code` | `dsh-harness-engine-acp` | `kimi acp`; model through root `-m`, no configOptions/efforts, sign in with `kimi login` or `kimi acp --login`, resume via `load` |
| `harness-engine-zcode` | `dsh-harness-engine-acp` | `node` runs the separate third-party Apache-2.0 `acp-extension-zcode` 0.91.0 adapter over the standalone `zcode-cli` extracted from the ZCode 4.0.0 desktop installer (`zcode.cjs` 0.18.0); ACP `model`/`thought` map to model/effort, sign in with `zcode login`, resume via `load` |
| `harness-engine-claude-code` | `dsh-harness-engine-claude` | `claude -p` stream-json; model and effort through `--model` and `--effort` |
| `harness-engine-codex` | `dsh-harness-engine-codex` | `codex app-server --stdio`; model on the thread and effort on `turn/start` |
| `harness-engine-pi` | `dsh-harness-engine-pi` | `pi --mode rpc --offline`; models from Pi's agent directory and configured routes |

The CLI engine rows start `agy`, `grok`, `claude`, `codex`, `pi`, `opencode`, and `kimi` from `PATH`; ZCode starts `node` with the third-party adapter described below. A profile patch keyed by row id replaces a row's config, for example to name an absolute executable, other models, or a built `lib/index.js` path while developing from source. Sign in with each CLI before its first Session. Grok Build returns `auth_required` until you run `grok login`; OpenCode requires `opencode auth login` and resumes its advertised sessions with `load`. Kimi Code initializes over ACP but `session/new` returns authentication required until you run `kimi login` or `kimi acp --login`; it resumes with `load`.

OpenCode permissions: the bundled `routes.opencode.env.OPENCODE_CONFIG_CONTENT` sets OpenCode's own `permission` policy to `ask` for `edit`, `write`, `bash`, and `webfetch` while leaving `read` allowed by default. Putting the value on the route injects it as a literal environment entry for the OpenCode child process, so it does not depend on an ambient shell value and does not affect other engine rows. These asks make OpenCode send ACP `session/request_permission`; the existing ACP handler answers through the Session permission preset: `workspace-write` asks, `danger-full-access` allows, fallback rejects. This is OpenCode's tool permission policy, not its build/plan mode.

ZCode uses a separate third-party ACP adapter, not an official ZCode ACP: the row runs `node` directly on `acp-extension-zcode` 0.91.0's absolute `dist/cli.js` (not a `.cmd` shim) and its route env points `ZCODE_BIN` at the standalone `zcode-cli/glm/zcode.cjs`, `ZCODE_NODE` at Node.js 22+, and `ZCODE_BUILTIN_PROVIDER_CONFIG_FILE` at `zcode-cli/config/provider/zcode-builtin.json`. Those files are the standalone headless CLI extracted from the ZCode 4.0.0 desktop installer (`zcode.cjs` 0.18.0) plus its config provider JSON; keep them in the standalone `zcode-cli` directory (default `D:/01_DevTools/dsh-engine-clis/zcode-cli`). Install `npm install -g acp-extension-zcode`, then sign in with `zcode login` (existing Session credentials can be reused automatically). No ZCode desktop app or TUI installation is needed; this row uses only the extracted headless CLI. The row's only observed model is `account:bigmodel-individual-coding-plan\GLM-5.3` (GLM-5.3, efforts low/high/max, default max, text/image). A pre-login DSH smoke reached initialize/session new but the adapter rejected model selection because it had no provider-registry snapshot; sign in before using this row. Login-dependent prompts and permission behavior remain unverified.

Auxiliary model calls for Session titles, compaction, timeline reports, and plugins are not sent to those external CLIs. They prefer the engine row's `auxiliaryRoute: { provider, model }`; without it, the Harness chooses the host's current native default model. The bundle therefore stores no account, provider, or model ID for these calls.

In a new Session, open the model selector and choose **Engine**, **Model**, or **Reasoning effort** before the first message. Choosing an engine records that engine's default model; choosing one of the engine's models selects that engine on the engine row. The engine pane shows the current engine, model, and reasoning effort (Selected or Not selected) and offers **Lock current selection**; once locked, every engine in the list stays visible read-only with a lock glyph and Locked. The agent preset stays whatever mode you picked (for example Standard). After the first message the Session also keeps that harness and model.

-----

<a id="understand-the-implementation"></a>
## Understand the implementation

<details>
<summary>Implementation internals — click to expand</summary>

### Source map

| File | Role |
|---|---|
| [`cordis.patch.yml`](cordis.patch.yml) | The inserted rows |
| [`src/index.ts`](src/index.ts) | Empty module entry of the bundle package |

</details>

-----

<a id="further-exploration"></a>
## Further Exploration

- [Harness binding](../harness/README.md) — choosing, binding, and locking a Session's harness and model.
- [ACP engine](../harness-engine-acp/README.md) — the engine rows' fields and recovery.
- [Agent presets](../../preset/agent-preset/README.md) — the preset declarations the layer inserts.

-----

<a id="model-experience"></a>
## Model Experience

Indirectly, through [`dsh-harness`](../harness/README.md#model-experience) and the [ACP engine](../harness-engine-acp/README.md#model-experience), which this layer mounts.

#### KV Cache effect

None of its own; the mounted packages describe how engine conversations and the model lock keep cache prefixes.

## Known Limitations and Deferred Work

<a id="known-limitations-and-deferred-work"></a>

- **Model lists are a starting set** — engine CLIs accept models this layer does not list; add them through a profile patch of the engine row.
- **No Claude Code or Codex harness yet** — those engines are not part of this layer.

<a id="dev-note"></a>
### Dev Note

<details>
<summary>Working context for maintainers — click to expand</summary>

None.

</details>
