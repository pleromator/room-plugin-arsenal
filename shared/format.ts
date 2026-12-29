// Arsenal — tipi, inventario, ambiente (solo nomi chiave) e report del loadout locale.

export type ArsenalHealth = "ok" | "warn" | "error" | "unknown";
export type ArsenalProvenance = "builtin" | "catalog" | "direct";
export type ArsenalPluginStatus =
  | "needs-configuration"
  | "degraded"
  | "disabled"
  | "error"
  | "incompatible"
  | "missing"
  | "running"
  | "starting";

export interface ArsenalPlugin {
  id: string;
  name: string;
  version: string;
  enabled: boolean;
  status: ArsenalPluginStatus;
  icon: string | null;
  provenance: ArsenalProvenance;
  description: string | null;
  source: string;
  cliCommand: string | null;
  schedules: number;
  services: string[];
  capabilities: string[];
}

export interface ArsenalProvider {
  id: string;
  name: string;
  status: string;
  accountEmail: string | null;
  planLabel: string | null;
  version: string | null;
  message: string | null;
  health: ArsenalHealth;
}

export interface ArsenalTool {
  id: string;
  command: string;
  label: string;
  found: boolean;
  version: string | null;
  detail: string | null;
}

export interface ArsenalEnvKey {
  name: string;
  inProcess: boolean;
  inCloud: boolean;
}

export interface ArsenalCloud {
  ready: boolean;
  signedIn: boolean;
  email: string | null;
  plan: string | null;
  syncState: string | null;
  macAccessLevel: string | null;
  variables: string[];
  mcp: string[];
  repos: string[];
  setupLines: number;
  commitEmail: string | null;
}

export interface ArsenalTheme {
  activeId: string | null;
  activeName: string | null;
  customCount: number;
  pluginThemeCount: number;
  platform: string | null;
}

export interface ArsenalSnapshot {
  at: number;
  refreshMs: number;
  cached: boolean;
  plugins: {
    total: number;
    enabled: number;
    running: number;
    attention: number;
    items: ArsenalPlugin[];
  };
  providers: {
    total: number;
    ready: number;
    attention: number;
    items: ArsenalProvider[];
  };
  tools: {
    total: number;
    found: number;
    items: ArsenalTool[];
  };
  environment: {
    count: number;
    processCount: number;
    cloudCount: number;
    keys: ArsenalEnvKey[];
    cloud: ArsenalCloud;
  };
  theme: ArsenalTheme;
  warnings: string[];
}

export const ARSENAL_TTL_MS = 60_000;

export const TOOL_DEFS: { id: string; command: string; label: string; args: string[] }[] = [
  { id: "git", command: "git", label: "Git", args: ["--version"] },
  { id: "node", command: "node", label: "Node.js", args: ["--version"] },
  { id: "npm", command: "npm", label: "npm", args: ["--version"] },
  { id: "pnpm", command: "pnpm", label: "pnpm", args: ["--version"] },
  { id: "bun", command: "bun", label: "Bun", args: ["--version"] },
  { id: "python", command: "python", label: "Python", args: ["--version"] },
  { id: "uv", command: "uv", label: "uv", args: ["--version"] },
  { id: "gh", command: "gh", label: "GitHub CLI", args: ["--version"] },
  { id: "rg", command: "rg", label: "ripgrep", args: ["--version"] },
  { id: "jq", command: "jq", label: "jq", args: ["--version"] },
  { id: "curl", command: "curl", label: "curl", args: ["--version"] },
  { id: "docker", command: "docker", label: "Docker", args: ["--version"] },
  { id: "claude", command: "claude", label: "Claude Code", args: ["--version"] },
  { id: "codex", command: "codex", label: "Codex CLI", args: ["--version"] },
];

const ENV_KEY_PATTERN = /(^|_)(API_KEY|TOKEN|SECRET|PASSWORD|ACCESS_KEY|PRIVATE_KEY|DSN|DATABASE_URL)$/i;

export function pluginHealth(status: ArsenalPluginStatus): ArsenalHealth {
  if (status === "running") return "ok";
  if (status === "starting" || status === "needs-configuration" || status === "degraded") return "warn";
  if (status === "error" || status === "incompatible" || status === "missing") return "error";
  return "unknown";
}

export function pluginNeedsAttention(status: ArsenalPluginStatus): boolean {
  return status === "error" || status === "degraded" || status === "needs-configuration" || status === "incompatible" || status === "missing";
}

export function providerHealth(status: string): ArsenalHealth {
  const lower = status.toLowerCase();
  if (lower === "ready" || lower === "ok" || lower === "connected" || lower === "available") return "ok";
  if (lower === "expired" || lower === "unauthenticated" || lower === "error" || lower === "failed") return "error";
  if (lower === "unknown" || lower === "not_installed" || lower === "disabled") return "unknown";
  return "warn";
}

export function providerNeedsAttention(status: string): boolean {
  return providerHealth(status) === "error" || providerHealth(status) === "warn";
}

export function healthTag(health: ArsenalHealth): string {
  if (health === "ok") return "OK";
  if (health === "warn") return "WARN";
  if (health === "error") return "ERR";
  return "—";
}

export function buildEnvironmentKeys(
  processEnv: Record<string, string | undefined>,
  cloudNames: string[],
): ArsenalEnvKey[] {
  const map = new Map<string, ArsenalEnvKey>();
  for (const [name, value] of Object.entries(processEnv)) {
    if (typeof value !== "string" || value.length === 0) continue;
    if (!/^[A-Z][A-Z0-9_]*$/.test(name)) continue;
    if (!ENV_KEY_PATTERN.test(name)) continue;
    map.set(name, { name, inProcess: true, inCloud: false });
  }
  for (const raw of cloudNames) {
    const name = raw.trim();
    if (!name) continue;
    const existing = map.get(name);
    if (existing) existing.inCloud = true;
    else map.set(name, { name, inProcess: false, inCloud: true });
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name));
}

export function sortPlugins(items: ArsenalPlugin[]): ArsenalPlugin[] {
  const provenanceRank: Record<ArsenalProvenance, number> = { direct: 0, catalog: 1, builtin: 2 };
  const healthRank = (item: ArsenalPlugin) => {
    const health = pluginHealth(item.status);
    if (health === "error") return 0;
    if (health === "warn") return 1;
    if (health === "ok") return 2;
    return 3;
  };
  return [...items].sort(
    (a, b) =>
      provenanceRank[a.provenance] - provenanceRank[b.provenance] ||
      healthRank(a) - healthRank(b) ||
      a.name.localeCompare(b.name),
  );
}

export function formatClock(at: number): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${pad(date.getHours())}:${pad(date.getMinutes())}:${pad(date.getSeconds())}`;
}

export function formatDay(at: number): string {
  const date = new Date(at);
  const pad = (value: number) => String(value).padStart(2, "0");
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatStamp(at: number): string {
  return `${formatDay(at)} ${formatClock(at)}`;
}

export function formatRelative(at: number, now = Date.now()): string {
  const delta = Math.max(0, now - at);
  if (delta < 60_000) return `${Math.floor(delta / 1000)}s fa`;
  if (delta < 3600_000) return `${Math.floor(delta / 60_000)}m fa`;
  if (delta < 24 * 3600_000) return `${Math.floor(delta / 3600_000)}h fa`;
  return `${Math.floor(delta / (24 * 3600_000))}g fa`;
}

export function formatReport(snapshot: ArsenalSnapshot): string {
  const lines: string[] = [];
  const p = snapshot.plugins;
  const pr = snapshot.providers;
  const t = snapshot.tools;
  const e = snapshot.environment;
  const c = e.cloud;
  const th = snapshot.theme;

  lines.push(`CLOUDROOM ARSENAL // ${formatStamp(snapshot.at)}`);
  lines.push(
    `PLUGIN ${p.total} · abilitati ${p.enabled} · running ${p.running} · attenzione ${p.attention}`,
  );
  lines.push(
    `PROVIDER ${pr.ready}/${pr.total} pronti · attenzione ${pr.attention} · ${pr.items
      .map((item) => `${item.id}:${item.status}`)
      .join(", ") || "nessun provider"}`,
  );
  lines.push(`TOOL ${t.found}/${t.total} trovati`);
  lines.push(
    `ENV ${e.count} chiavi presenti (process ${e.processCount} · cloud ${e.cloudCount})${
      e.keys.length > 0 ? ` · ${e.keys.map((key) => key.name).join(", ")}` : ""
    }`,
  );
  lines.push(
    `CLOUD ${c.signedIn ? c.email ?? "connesso" : "non connesso"}${c.plan ? ` · piano ${c.plan}` : ""} · sync ${
      c.syncState ?? "n/d"
    } · mac ${c.macAccessLevel ?? "n/d"} · ${c.variables.length} variabili · ${c.mcp.length} MCP · ${c.repos.length} repo`,
  );
  lines.push(
    `TEMA ${th.activeName ?? th.activeId ?? "n/d"}${th.customCount > 0 ? ` · ${th.customCount} custom` : ""}${
      th.pluginThemeCount > 0 ? ` · ${th.pluginThemeCount} plugin` : ""
    } · ${th.platform ?? "n/d"} · refresh ${snapshot.refreshMs}ms${snapshot.cached ? " · cache" : ""}`,
  );
  if (snapshot.warnings.length > 0) lines.push(`AVVISI ${snapshot.warnings.join(" · ")}`);

  lines.push("");
  lines.push("PLUGIN");
  if (p.items.length === 0) lines.push("  nessun plugin");
  for (const plugin of p.items) {
    const extras = [
      plugin.provenance,
      plugin.enabled ? "on" : "off",
      plugin.schedules > 0 ? `${plugin.schedules} schedule` : "",
      plugin.services.length > 0 ? `${plugin.services.length} servizi` : "",
      plugin.cliCommand ? `cli ${plugin.cliCommand}` : "",
      plugin.capabilities.length > 0 ? `${plugin.capabilities.length} capability` : "",
    ].filter(Boolean);
    lines.push(
      `  [${healthTag(pluginHealth(plugin.status))}] ${plugin.id} v${plugin.version} · ${plugin.status} · ${extras.join(" · ")}`,
    );
  }

  lines.push("");
  lines.push("PROVIDER");
  if (pr.items.length === 0) lines.push("  nessun provider");
  for (const provider of pr.items) {
    const extras = [
      provider.health === "unknown" ? "" : healthTag(provider.health),
      provider.planLabel,
      provider.accountEmail,
      provider.version ? `v${provider.version}` : "",
      provider.message,
    ].filter(Boolean);
    lines.push(`  ${provider.id} · ${provider.status}${extras.length > 0 ? ` · ${extras.join(" · ")}` : ""}`);
  }

  lines.push("");
  lines.push("TOOL");
  for (const tool of t.items) {
    lines.push(
      tool.found
        ? `  [OK] ${tool.label} · ${tool.command}${tool.version ? ` · ${tool.version}` : ""}`
        : `  [--] ${tool.label} · ${tool.command} non trovato`,
    );
  }

  lines.push("");
  lines.push("AMBIENTE");
  if (e.keys.length === 0) lines.push("  nessuna chiave ambiente rilevata");
  for (const key of e.keys) {
    const sources = [key.inProcess ? "process" : "", key.inCloud ? "cloud" : ""].filter(Boolean).join("+");
    lines.push(`  ${key.name} · ${sources}`);
  }
  return lines.join("\n");
}
