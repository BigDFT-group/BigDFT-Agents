# BigDFT-Agents

**Let your AI coding agent install, run, and develop [BigDFT](https://bigdft.org).**

Skills, MCP servers, and agents for the BigDFT electronic structure code,
packaged as plugins for Claude Code, Codex, VS Code (GitHub Copilot Chat),
Hermes, Pi, and OpenCode.

## Quick start

In Claude Code:

```text
/plugin marketplace add BigDFT-group/BigDFT-Agents
/plugin install bigdft@bigdft-agents-marketplace
/reload-plugins
```

Then ask: *"Help me install BigDFT from source on this machine."*

Using another agent? Jump to [Install](#install).

## What's inside

| Plugin | What your agent can do with it | Needs |
|---|---|---|
| `bigdft` | Use BigDFT: build it from source, write input files, construct PyBigDFT systems, set pseudopotentials and linear scaling, read logfiles. | skills only |
| `bigdft-dev` | Work on BigDFT's Fortran: guides to Futile, ATlab, liborbs, PSolver, KB projectors, and the input-variable pipeline, plus performance tuning with calibrated kernels and application validation. | skills only |
| `remotemanager` | Run RemoteManager Dataset campaigns on local and HPC machines. The MCP server lives in the external [remotemanager-MCP](https://gitlab.com/luigigenovese/remotemanager-mcp) repository. | `uv` |
| `laraq` | Turn a natural-language request into BigDFT Python code: research the docs, validate, dry-run, and execute in-process. Remote runs go through `remotemanager`. | `uv`, subagents |

Where each one runs:

| | Claude Code | Codex | VS Code | Hermes | Pi | OpenCode |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `bigdft` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `bigdft-dev` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `remotemanager` | ✓ | ✓ | ✓ | ✓ | ✓ | ✓ |
| `laraq` | ✓ | ✓ [¹](#codex) | – | – | – | – |

`laraq`'s analysis steps are Claude Code subagents, so it needs a harness that
can run them. Elsewhere, use `bigdft` for guidance and `remotemanager` to run.

### Try it

- **bigdft**: *"Write an input file for a geometry optimization of this
  molecule."* · *"Summarize the energies and convergence in this logfile."*
- **remotemanager**: *"Set up RemoteManager for first use."*
- **laraq**: *"Generate BigDFT code to build a water molecule and compute its
  total energy."*

## Install

`remotemanager` and `laraq` start their MCP servers with `uv tool run`, so
[install `uv`](https://docs.astral.sh/uv/getting-started/installation/) first
and restart your agent so it sees your `PATH` (an agent launched from a
desktop menu may not; use the [manual setup](#anything-else) with an absolute
path to `uv`). `bigdft` and `bigdft-dev` need neither.

Install only the plugins you use. You can add more later.

### Claude Code

```text
/plugin marketplace add BigDFT-group/BigDFT-Agents
/plugin install bigdft@bigdft-agents-marketplace
/reload-plugins
```

Swap `bigdft` for `bigdft-dev`, `remotemanager`, or `laraq`, or browse with
`/plugin`.

### Codex

```sh
codex plugin marketplace add BigDFT-group/BigDFT-Agents
```

Then open `/plugins`, select `bigdft-agents-marketplace`, install what you
want, and start a new thread.

Codex cannot bundle agents in a plugin, so `laraq` needs one extra step. From
a checkout of this repository:

```sh
mkdir -p ~/.codex/agents
cp plugins/laraq/codex-agents/*.toml ~/.codex/agents/
```

(Use `<project>/.codex/agents/` to limit them to one project.)

### VS Code (GitHub Copilot Chat)

Open the Command Palette (`Cmd+Shift+P` on macOS, `Ctrl+Shift+P` elsewhere),
run **Chat: Add Plugin Marketplace**, and enter:

```text
https://github.com/BigDFT-group/BigDFT-Agents
```

Then open **Chat: Manage Plugin Marketplaces**, pick
`bigdft-agents-marketplace`, and click **Install** on the plugins you want.
They land in `~/.copilot/installed-plugins/bigdft-agents-marketplace/`.

### Hermes

Hermes installs each plugin by path, one command per plugin:

```sh
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/bigdft --enable --force
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/bigdft-dev --enable
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/remotemanager --enable
```

`bigdft` needs `--force`: Hermes blocks third-party plugins its scanner has
findings on, and here they are low severity (skills that declare
`allowed-tools`, and Python snippets that read `os.environ`). Read what Hermes
prints, then re-run with `--force`. Start a new session afterwards; skills are
named `<plugin>:<skill>`, such as `bigdft:bigdft-install`.

### Pi

```sh
pi install git:github.com/BigDFT-group/BigDFT-Agents@main
```

This loads the `bigdft`, `bigdft-dev`, and `remotemanager` skills; turn
individual ones off with `pi config`. Pi gets MCP servers separately, so add
RemoteManager's once and check it:

```sh
pi mcp add remotemanager-generic -- uv tool run --quiet --from git+https://gitlab.com/luigigenovese/remotemanager-mcp.git@master remotemanager-generic-mcp
pi mcp list
```

### OpenCode

```sh
opencode plugin add 'github:BigDFT-group/BigDFT-Agents#main'
```

This loads the `bigdft`, `bigdft-dev`, and `remotemanager` skills and starts
the RemoteManager MCP server. To load only some, point OpenCode at a clone
instead and list them in `options`:

```json
{ "plugins": [{ "package": "/path/to/BigDFT-Agents", "options": { "plugins": ["bigdft"] } }] }
```

### Anything else

Open this repository in your agent and say:

> Install BigDFT-Agents for this harness. Ask me which plugins I use, then
> set up the MCP servers and skills for them.

Or do it by hand: register the stdio servers from `plugins/remotemanager/.mcp.json`
and `plugins/laraq/.mcp.json` with your harness, and install the skill
directories you want:

```text
plugins/bigdft/skills/
plugins/bigdft-dev/skills/
plugins/remotemanager/skills/
```

## Configure

`bigdft` and `bigdft-dev` need nothing. The other two keep their settings in
local files, never in marketplace metadata, and each has a configuring skill
that writes the file and checks it before any real work. Just ask the agent.

| Plugin | Settings file | Skill |
|---|---|---|
| `remotemanager` | `~/.config/remotemanager-mcp/config.yaml`, plus a machine database | `remotemanager-configuring` |
| `laraq` | `~/.laraq/config.toml` (or `LARAQ_CONFIG`): the embedding provider for docs search | `laraq-configuring` |

## Running on a cluster

Submitting and monitoring jobs, browsing remote files, and searching a
machine's guide live in
[HPC Rookery](https://github.com/william-dawson/hpc-rookery), which serves
every machine, TGCC Irene included, through one server. Install it next to
these plugins; its README covers the same harnesses. In Claude Code:

```text
/plugin marketplace add william-dawson/hpc-rookery
/plugin install hpc@hpc-marketplace
/plugin install hpc-irene@hpc-marketplace
```

Adastra is a Rookery facility. Its [upstream port](https://github.com/william-dawson/hpc-rookery/pull/17)
must be included in the Rookery revision you install. Then install
`hpc-adastra@hpc-marketplace` alongside `hpc@hpc-marketplace` and select
`facility="adastra"` for live cluster operations.

For repeated BigDFT runs or remote rebuilds, point the RemoteManager plugin at
the [RemoteComputer catalog](https://gitlab.com/l_sim/remote/computers).
Rookery supplies the facilities and live tools. The catalog supplies scheduler
templates and application environments to RemoteManager campaigns.

## Development

Each plugin's `.claude-plugin/plugin.json` and `.mcp.json` are the source of
truth. The portable `plugin.json` and `mcp.json` that Hermes reads are
generated from them:

```bash
python scripts/render_manifests.py           # regenerate
python scripts/render_manifests.py --check   # fail if stale, or if the Codex manifest disagrees
```

The `laraq` server has its own tests:

```bash
cd server && uv run pytest tests/laraq_test_*.py -v
```

Design rules, harness targets, and how to test install commands are in
[`AGENTS.md`](AGENTS.md).
