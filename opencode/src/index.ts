/**
 * OpenCode plugin for BigDFT-Agents: harness glue, not a second engine.
 *
 * Contributes the skills of the plugins that work without Claude Code
 * subagents (bigdft, bigdft-dev, remotemanager) and registers the
 * RemoteManager MCP server, using the very command plugins/remotemanager/
 * .mcp.json gives Claude Code and Codex, so there is one source of truth.
 * `laraq` is not offered: its analysis steps are Claude Code subagents.
 *
 * Option (object form in opencode.json, read via ctx.options):
 *   plugins: string[]  which of bigdft, bigdft-dev, remotemanager to load
 *                      (default: all three)
 *
 * Nothing here writes to stdout, and nothing is read at import time.
 */
import { existsSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

import { Plugin, Skill, type Mcp } from "@opencode/plugin";

/** Plugins offered here. laraq is deliberately absent (needs subagents). */
const OFFERED = ["bigdft", "bigdft-dev", "remotemanager"] as const;

/**
 * The plugin lives at <repo>/opencode/src/index.ts, whether that repo is a
 * checkout (local path config) or an installed git package (the whole
 * repository is the package — see the root package.json `exports`).
 */
const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "..");

/** Parse the SKILL.md frontmatter these plugins' skills all carry. */
function parseFrontmatter(text: string): { name?: string; description?: string; body: string } {
	if (!text.startsWith("---\n")) return { body: text };
	const end = text.indexOf("\n---\n", 4);
	if (end === -1) return { body: text };
	const front = text.slice(4, end);
	const body = text.slice(end + 5);
	const name = /^name:\s*(.+)$/m.exec(front)?.[1]?.trim();
	const description = /^description:\s*(.+)$/m.exec(front)?.[1]?.trim();
	return { name, description, body };
}

/** Collect Skill.Info entries for each selected plugin's skills/ directory. */
function skillEntries(plugins: readonly string[]): Skill.Info[] {
	const entries: Skill.Info[] = [];
	for (const plugin of plugins) {
		const dir = join(repoRoot, "plugins", plugin, "skills");
		if (!existsSync(dir)) continue;
		for (const name of readdirSync(dir)) {
			const path = join(dir, name, "SKILL.md");
			if (!existsSync(path)) continue;
			const parsed = parseFrontmatter(readFileSync(path, "utf8"));
			if (!parsed.name) continue; // malformed skill: let the loader skip it
			entries.push({
				id: Skill.ID.make(name),
				name: Skill.Name.make(parsed.name),
				description: parsed.description,
				path: Skill.Info.fields.path.make(path),
				content: parsed.body,
			});
		}
	}
	return entries;
}

/** The RemoteManager stdio servers, read from the plugin's own .mcp.json. */
function remotemanagerServers(): Record<string, Mcp.ServerConfig> {
	const file = join(repoRoot, "plugins", "remotemanager", ".mcp.json");
	if (!existsSync(file)) {
		throw new Error(
			"bigdft-agents plugin: plugins/remotemanager/.mcp.json not found next to the plugin — " +
				"it must load from a full checkout or a repository install, not a bare copy",
		);
	}
	const parsed = JSON.parse(readFileSync(file, "utf8")) as {
		mcpServers?: Record<string, { command: string; args?: string[] }>;
	};
	const servers: Record<string, Mcp.ServerConfig> = {};
	for (const [name, server] of Object.entries(parsed.mcpServers ?? {})) {
		servers[name] = {
			type: "local",
			command: [server.command, ...(server.args ?? [])],
			// uv cold-resolves the git ref on the very first launch; the
			// 30s startup default is too tight for that.
			timeout: { startup: 120_000 },
		};
	}
	return servers;
}

export default Plugin.define({
	id: "bigdft-agents",
	async setup(ctx) {
		const options = ctx.options as { plugins?: unknown };
		const requested = Array.isArray(options.plugins)
			? options.plugins.filter((p): p is string => typeof p === "string")
			: [...OFFERED];

		// Fail loud on a config typo (or an attempt to load laraq).
		const unknown = requested.filter((p) => !(OFFERED as readonly string[]).includes(p));
		if (unknown.length > 0) {
			throw new Error(
				`bigdft-agents plugin: unknown plugin(s): ${unknown.join(", ")} — ` +
					`valid: ${OFFERED.join(", ")}`,
			);
		}

		const registrations = [
			await ctx.skill.transform((editor) => {
				for (const skill of skillEntries(requested)) editor.add(skill);
			}),
		];
		if (requested.includes("remotemanager")) {
			const servers = remotemanagerServers();
			registrations.push(
				await ctx.mcp.transform((editor) => {
					for (const [name, server] of Object.entries(servers)) editor.set(name, server);
				}),
			);
		}

		return async () => {
			for (const registration of registrations) await registration.dispose();
		};
	},
});
