"""Render each plugin's portable manifests from its Claude Code manifest.

    python scripts/render_manifests.py            # rewrite in place
    python scripts/render_manifests.py --check    # exit 1 if stale or out of sync

`plugins/<name>/.claude-plugin/plugin.json` is the source of truth for a
plugin's name, version, description, author, repository and keywords. From it
(and from `.mcp.json`, when the plugin starts MCP servers) this writes the
two files the Agent Plugins v1 format uses, which Hermes and other
harnesses read from the plugin root:

    plugins/<name>/plugin.json
    plugins/<name>/mcp.json        # only when .mcp.json exists

It also checks that `.codex-plugin/plugin.json` agrees with the source on
those same fields. That one is hand-written (it carries Codex-only display
metadata), so it is checked rather than generated: bump a version in the
Claude manifest and the check fails until the Codex copy matches.

Standard library only.
"""
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
PLUGINS = ROOT / "plugins"
PLUGIN_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/plugin.schema.json"
MCP_SCHEMA = "https://agent-plugins.org/schemas/1.0.0/mcp.schema.json"
SHARED_FIELDS = ("name", "version", "description", "author", "repository", "keywords")


def read(path: Path) -> dict:
    return json.loads(path.read_text(encoding="utf-8"))


def dump(data: dict) -> str:
    return json.dumps(data, indent=2, ensure_ascii=False) + "\n"


def portable_plugin(source: dict) -> dict:
    return {"$schema": PLUGIN_SCHEMA, **{k: source[k] for k in SHARED_FIELDS if k in source}}


def portable_mcp(mcp_json: dict) -> dict:
    servers = {}
    for name, server in mcp_json["mcpServers"].items():
        servers[name] = {"type": "stdio", **server}
    return {"$schema": MCP_SCHEMA, "mcpServers": servers}


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.split("\n\n")[0])
    parser.add_argument("--check", action="store_true",
                        help="exit 1 if a generated file is stale or the Codex manifest disagrees")
    check = parser.parse_args().check

    problems: list[str] = []
    for plugin in sorted(p for p in PLUGINS.iterdir() if p.is_dir()):
        source = read(plugin / ".claude-plugin" / "plugin.json")

        codex = read(plugin / ".codex-plugin" / "plugin.json")
        for field in SHARED_FIELDS:
            if source.get(field) != codex.get(field):
                problems.append(f"{plugin.name}: .codex-plugin/plugin.json disagrees on '{field}'")

        wanted = {plugin / "plugin.json": dump(portable_plugin(source))}
        mcp_source = plugin / ".mcp.json"
        if mcp_source.exists():
            wanted[plugin / "mcp.json"] = dump(portable_mcp(read(mcp_source)))

        for path, text in wanted.items():
            current = path.read_text(encoding="utf-8") if path.exists() else None
            if current == text:
                continue
            if check:
                problems.append(f"{path.relative_to(ROOT)} is stale")
            else:
                path.write_text(text, encoding="utf-8")
                print(f"wrote {path.relative_to(ROOT)}")

    for problem in problems:
        print(f"error: {problem}", file=sys.stderr)
    if problems and check:
        print("run: python scripts/render_manifests.py", file=sys.stderr)
    return 1 if problems else 0


if __name__ == "__main__":
    sys.exit(main())
