# BigDFT-Agents

BigDFT-Agents is a set of plugins for working with the
[BigDFT](https://bigdft.org) electronic structure code from AI coding agents
such as Claude Code, Codex, Hermes, Pi, OpenCode, VS Code (GitHub Copilot
Chat), etc. From your own computer, an AI coding agent can help you install
and use BigDFT, generate and run BigDFT calculations from natural language,
develop BigDFT's Fortran internals, and drive RemoteManager campaigns on
local and HPC machines.

## Included plugins

This marketplace distributes four plugins. Install only the ones you need.

- `bigdft`: skills for using the BigDFT electronic structure code as an end
  user -- install from source, generate input files, build PyBigDFT systems,
  configure pseudopotentials and linear scaling, and parse logfile output.
  Skills only, no MCP server.
- `bigdft-dev`: developer guides for BigDFT's Fortran internals -- Futile,
  ATlab, liborbs, PSolver, KB projectors, and the input-variable pipeline.
  Skills only, no MCP server.
- `remotemanager`: RemoteManager Dataset campaign tools. The Python MCP server
  remains in the external `remotemanager-MCP` repository and is installed at
  launch time with `uv tool run`. User-specific paths are read from
  `~/.config/remotemanager-mcp/config.yaml`, not from marketplace metadata.
  Remote execution of BigDFT calculations uses this plugin.
- `laraq`: generate, validate, dry-run, and execute BigDFT Python code from
  natural-language queries, via RAG research over the BigDFT documentation
  and subagent-driven analysis (intent extraction, physics-parameter
  extraction, feasibility checking, query expansion, code generation).
  Execution is always in-process; remote/HPC submission of the generated
  code uses the `remotemanager` plugin, same as `bigdft`.

Which plugins each harness can use:

| Plugin | Claude Code | Codex | VS Code | Hermes | Pi | OpenCode |
|---|:-:|:-:|:-:|:-:|:-:|:-:|
| `bigdft` | yes | yes | yes | yes | yes | yes |
| `bigdft-dev` | yes | yes | yes | yes | yes | yes |
| `remotemanager` | yes | yes | yes | yes | yes | yes |
| `laraq` | yes | yes (copy its agents) | no | no | no | no |

`laraq`'s analysis steps are Claude Code subagents, so it needs a harness
that can run them. Codex can run them once you copy their definitions into
place (see [Codex](#codex)). On the other harnesses, use `bigdft` for
guidance and `remotemanager` for running.

## Cluster access lives in HPC Rookery

Submitting and monitoring jobs on a supercomputer is not done here. TGCC
**Irene**, which used to be the `irene` plugin in this repository, and every
other machine are served by
[HPC Rookery](https://github.com/william-dawson/hpc-rookery) through one
server. Install it next to these plugins; its README has the same
per-harness instructions as below.

For Claude Code:

```text
/plugin marketplace add william-dawson/hpc-rookery
/plugin install hpc@hpc-marketplace
/plugin install hpc-irene@hpc-marketplace
```

Rookery's tools take a facility argument, so an Irene call is
`get_resources(facility="irene")`. Its `irene-configuring` skill walks
through the `~/.hpc-agent/irene.json` settings.

## Install

Install [`uv`](https://docs.astral.sh/uv/getting-started/installation/)
before adding the `remotemanager` or `laraq` plugins. They start their MCP
servers with `uv tool run`, so `uv` must be on your `PATH` before your agent
starts them:

```bash
brew install uv        # or: curl -LsSf https://astral.sh/uv/install.sh | sh
```

Restart your agent after installing uv so it inherits the updated `PATH`. If
the agent is launched from a desktop menu rather than a shell, it may not
inherit `PATH` at all; in that case, use the manual configuration below with
an absolute path to `uv`. The `bigdft` and `bigdft-dev` plugins are skills
only and need neither `uv` nor an MCP server.

Choose the plugins you use. You can add more later.

### Claude Code

Inside a Claude Code session, add the marketplace:

```text
/plugin marketplace add BigDFT-group/BigDFT-Agents
```

Then install the plugins you want and reload:

```text
/plugin install bigdft@bigdft-agents-marketplace
/reload-plugins
```

Swap `bigdft` for `bigdft-dev`, `remotemanager`, or `laraq` to install the
others. You can also browse them with `/plugin` and the Discover tab.

### Codex

Register this repository as a marketplace once from your terminal:

```sh
codex plugin marketplace add BigDFT-group/BigDFT-Agents
```

Then, inside Codex, open the plugin browser:

```text
/plugins
```

Select `bigdft-agents-marketplace`, install the plugins you want, and start a
new thread to use their skills and tools.

Codex cannot bundle custom agents in a plugin, so `laraq`'s subagents need one
manual step. Copy their definitions from a checkout of this repository:

```sh
mkdir -p ~/.codex/agents
cp plugins/laraq/codex-agents/*.toml ~/.codex/agents/
```

Use `<project>/.codex/agents/` instead to limit them to one project.

### VS Code (GitHub Copilot Chat)

Open the Command Palette (`Cmd+Shift+P` on macOS, `Ctrl+Shift+P`
elsewhere) and run **Chat: Add Plugin Marketplace**. Enter this repository's
URL and press Enter to confirm:

```text
https://github.com/BigDFT-group/BigDFT-Agents
```

Then browse the marketplace's plugins (for example from **Chat: Manage Plugin
Marketplaces**), select `bigdft-agents-marketplace`, and click **Install** on
`bigdft`, `bigdft-dev` and `remotemanager` as you need them. Once installed,
a plugin shows an **Installed** badge and lives under
`~/.copilot/installed-plugins/bigdft-agents-marketplace/`.

### Hermes

Hermes installs each plugin straight from this repository by path (it has no
marketplace step for this repo), one command per plugin:

```sh
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/bigdft --enable --force
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/bigdft-dev --enable
hermes plugins install BigDFT-group/BigDFT-Agents/plugins/remotemanager --enable
```

`bigdft` needs `--force`. Hermes scans every plugin before it installs, and
treats a third-party source with findings as blocked (`Decision: BLOCKED ...
Use --force to override`). The findings in `bigdft` are low severity: its
skills declare `allowed-tools` in their frontmatter, and its Python snippets
read `os.environ`. Read what Hermes prints, and re-run with `--force` once
you are satisfied. The other two install without it.

Start a new session afterwards. Skills are named `<plugin>:<skill>`, for
example `bigdft:bigdft-install`. To see what is installed, run
`hermes plugins list`.

### Pi

Install once. The package carries the `bigdft`, `bigdft-dev` and
`remotemanager` skills:

```sh
pi install git:github.com/BigDFT-group/BigDFT-Agents@main
```

Skills load in every session. Turn individual ones off with `pi config`.

Pi connects to MCP servers you register with it. To use the RemoteManager
tools, add its server once:

```sh
pi mcp add remotemanager-generic -- uv tool run --quiet --from git+https://gitlab.com/luigigenovese/remotemanager-mcp.git@master remotemanager-generic-mcp
```

Check it with `pi mcp list`.

### OpenCode

OpenCode reads skills from directories you list in its config, so clone this
repository once and point at it:

```sh
git clone https://github.com/BigDFT-group/BigDFT-Agents.git
```

Then add this to `~/.config/opencode/opencode.json` (or an `opencode.json` in
a project), replacing `/path/to` with where you cloned it:

```json
{
  "$schema": "https://opencode.ai/config.json",
  "skills": [
    "/path/to/BigDFT-Agents/plugins/bigdft/skills",
    "/path/to/BigDFT-Agents/plugins/bigdft-dev/skills",
    "/path/to/BigDFT-Agents/plugins/remotemanager/skills"
  ],
  "mcp": {
    "remotemanager-generic": {
      "type": "local",
      "command": [
        "uv", "tool", "run", "--quiet",
        "--from", "git+https://gitlab.com/luigigenovese/remotemanager-mcp.git@master",
        "remotemanager-generic-mcp"
      ],
      "enabled": true
    }
  }
}
```

Leave out any plugin you don't use. Check the MCP server with
`opencode mcp list`. Update the skills with `git pull` in the clone.

### Manual installation for any MCP-capable harness

You can ask your agent to install it for you. Open this repository in your
agent and say:

> Install BigDFT-Agents for this harness. Ask me which plugins I use, then
> set up the MCP servers and skills for them.

If the harness does not support plugins, register the MCP servers with its
normal stdio-MCP configuration, using the commands in
`plugins/remotemanager/.mcp.json` and `plugins/laraq/.mcp.json`. Then install
only the selected skill directories:

```text
plugins/bigdft/skills/          # using BigDFT
plugins/bigdft-dev/skills/      # developing BigDFT
plugins/remotemanager/skills/   # RemoteManager campaigns
```

## Configure

`bigdft` and `bigdft-dev` need no configuration. The other two read a local
settings file, and each has a configuring skill that walks through it and
checks the result before you do real work. You can ask the agent to run it.

- `remotemanager`: `~/.config/remotemanager-mcp/config.yaml`, plus a machine
  database for the computers you run on. Use `remotemanager-configuring`.
- `laraq`: `~/.laraq/config.toml` (or the path in `LARAQ_CONFIG`), which
  selects the embedding provider for documentation search. Use
  `laraq-configuring`.

Marketplace metadata stays free of user-specific values; they belong in
these files only.

## Development

Each plugin directory keeps one hand-written source of truth, its
`.claude-plugin/plugin.json`, and the portable manifests that Hermes and
other harnesses read are generated from it:

```bash
python scripts/render_manifests.py           # rewrite plugin.json and mcp.json
python scripts/render_manifests.py --check   # exit 1 if stale or out of sync
```

Run it after changing a plugin's name, version, description or `.mcp.json`.
The check also fails if `.codex-plugin/plugin.json` disagrees with the Claude
manifest, since that one is written by hand.

The `laraq` server has its own tests:

```bash
cd server
uv run pytest tests/laraq_test_*.py -v
uv run python -m laraq_mcp.doctor
```

[`AGENTS.md`](AGENTS.md) has the design rules for working on this repository.
