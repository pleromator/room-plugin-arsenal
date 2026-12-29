// Arsenal — inventario locale: plugin, provider, CLI, ambiente e tema. Zero rete.
import { defineRpcContract, type RoomPluginApi } from "@cloudroom-dev/plugin-sdk";
import { z } from "zod";
import {
  ARSENAL_TTL_MS,
  TOOL_DEFS,
  buildEnvironmentKeys,
  formatReport,
  pluginNeedsAttention,
  providerHealth,
  providerNeedsAttention,
  sortPlugins,
  type ArsenalCloud,
  type ArsenalPlugin,
  type ArsenalProvider,
  type ArsenalSnapshot,
  type ArsenalTheme,
} from "./shared/format";
import { probeTools } from "./shared/probe";

const pluginSchema: z.ZodType<ArsenalPlugin> = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  enabled: z.boolean(),
  status: z.enum([
    "needs-configuration",
    "degraded",
    "disabled",
    "error",
    "incompatible",
    "missing",
    "running",
    "starting",
  ]),
  icon: z.string().nullable(),
  provenance: z.enum(["builtin", "catalog", "direct"]),
  description: z.string().nullable(),
  source: z.string(),
  cliCommand: z.string().nullable(),
  schedules: z.number(),
  services: z.array(z.string()),
  capabilities: z.array(z.string()),
});

const providerSchema: z.ZodType<ArsenalProvider> = z.object({
  id: z.string(),
  name: z.string(),
  status: z.string(),
  accountEmail: z.string().nullable(),
  planLabel: z.string().nullable(),
  version: z.string().nullable(),
  message: z.string().nullable(),
  health: z.enum(["ok", "warn", "error", "unknown"]),
});

const toolSchema = z.object({
  id: z.string(),
  command: z.string(),
  label: z.string(),
  found: z.boolean(),
  version: z.string().nullable(),
  detail: z.string().nullable(),
});

const envKeySchema = z.object({
  name: z.string(),
  inProcess: z.boolean(),
  inCloud: z.boolean(),
});

const cloudSchema: z.ZodType<ArsenalCloud> = z.object({
  ready: z.boolean(),
  signedIn: z.boolean(),
  email: z.string().nullable(),
  plan: z.string().nullable(),
  syncState: z.string().nullable(),
  macAccessLevel: z.string().nullable(),
  variables: z.array(z.string()),
  mcp: z.array(z.string()),
  repos: z.array(z.string()),
  setupLines: z.number(),
  commitEmail: z.string().nullable(),
});

const themeSchema: z.ZodType<ArsenalTheme> = z.object({
  activeId: z.string().nullable(),
  activeName: z.string().nullable(),
  customCount: z.number(),
  pluginThemeCount: z.number(),
  platform: z.string().nullable(),
});

export const snapshotSchema: z.ZodType<ArsenalSnapshot> = z.object({
  at: z.number(),
  refreshMs: z.number(),
  cached: z.boolean(),
  plugins: z.object({
    total: z.number(),
    enabled: z.number(),
    running: z.number(),
    attention: z.number(),
    items: z.array(pluginSchema),
  }),
  providers: z.object({
    total: z.number(),
    ready: z.number(),
    attention: z.number(),
    items: z.array(providerSchema),
  }),
  tools: z.object({
    total: z.number(),
    found: z.number(),
    items: z.array(toolSchema),
  }),
  environment: z.object({
    count: z.number(),
    processCount: z.number(),
    cloudCount: z.number(),
    keys: z.array(envKeySchema),
    cloud: cloudSchema,
  }),
  theme: themeSchema,
  warnings: z.array(z.string()),
});

export const rpcContract = defineRpcContract({
  arsenal_get: {
    input: z.object({ force: z.boolean().optional() }),
    output: snapshotSchema,
  },
  arsenal_refresh: {
    input: z.null(),
    output: snapshotSchema,
  },
});

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

function shortText(value: string, max = 110): string {
  const text = value.replace(/\s+/g, " ").trim();
  if (text.length <= max) return text;
  return `${text.slice(0, max - 1)}…`;
}

function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(`timeout ${ms}ms`)), ms);
  });
  return Promise.race([promise, timeout]).finally(() => {
    if (timer) clearTimeout(timer);
  });
}

async function attempt<T>(label: string, warnings: string[], fallback: T, run: () => Promise<T>, ms = 3500): Promise<T> {
  try {
    return await withTimeout(run(), ms);
  } catch (error) {
    warnings.push(`${label}: ${shortText(errorMessage(error), 70)}`);
    return fallback;
  }
}

function providerSortRank(provider: ArsenalProvider): number {
  if (provider.health === "error") return 0;
  if (provider.health === "warn") return 1;
  if (provider.health === "ok") return 2;
  return 3;
}

export default async function plugin(room: RoomPluginApi) {
  let cache: { at: number; snapshot: ArsenalSnapshot } | null = null;
  let inflight: Promise<ArsenalSnapshot> | null = null;

  const collectSnapshot = async (force: boolean): Promise<ArsenalSnapshot> => {
    const now = Date.now();
    if (!force && cache && now - cache.at < ARSENAL_TTL_MS) {
      return { ...cache.snapshot, cached: true };
    }
    if (inflight) return inflight;
    inflight = (async () => {
      const started = Date.now();
      const warnings: string[] = [];
      const [pluginsRes, statesRes, cloudStatusRes, cloudEnvRes, configRes, tools] = await Promise.all([
        attempt("Plugin", warnings, null, () => room.sdk.plugins.list(), 4500),
        attempt("Provider", warnings, null, () => room.sdk.system.providerStates(), 3000),
        attempt("Stato Cloud", warnings, null, () => room.sdk.cloudroom.status(), 3000),
        attempt("Ambiente Cloud", warnings, null, () => room.sdk.cloudroom.environment(), 3500),
        attempt("Configurazione", warnings, null, () => room.sdk.system.config(), 3500),
        probeTools(TOOL_DEFS, 4),
      ]);

      const pluginItems = sortPlugins(
        (pluginsRes?.plugins ?? []).map((entry) => ({
          id: entry.id,
          name: entry.name?.trim() || entry.id,
          version: entry.version,
          enabled: entry.enabled,
          status: entry.status as ArsenalPlugin["status"],
          icon: entry.icon ?? null,
          provenance: entry.provenance,
          description: entry.description ?? null,
          source: entry.sourceDisplay || entry.source,
          cliCommand: entry.cliCommand?.name ?? null,
          schedules: entry.schedules.length,
          services: entry.services.map((service) => `${service.name}:${service.state}`),
          capabilities: entry.capabilities.map((capability) => capability.label),
        })),
      );

      const providerItems: ArsenalProvider[] = (statesRes?.providers ?? [])
        .map((provider) => ({
          id: provider.providerId,
          name: provider.displayName,
          status: provider.status,
          accountEmail: provider.accountEmail ?? null,
          planLabel: provider.planLabel ?? null,
          version: provider.installedVersion ?? null,
          message: provider.statusMessage ?? null,
          health: providerHealth(provider.status),
        }))
        .sort((a, b) => providerSortRank(a) - providerSortRank(b) || a.name.localeCompare(b.name));

      const cloud: ArsenalCloud = {
        ready: Boolean(cloudStatusRes?.ready),
        signedIn: Boolean(cloudStatusRes?.account) && !cloudStatusRes?.signedOut,
        email: cloudStatusRes?.account?.email ?? null,
        plan: cloudStatusRes?.plan ?? null,
        syncState: cloudStatusRes?.sync?.state ?? null,
        macAccessLevel: cloudStatusRes?.macAccessLevel ?? null,
        variables: (cloudEnvRes?.variables ?? []).map((variable) => variable.name),
        mcp: [...(cloudEnvRes?.mcp ?? [])],
        repos: [...(cloudEnvRes?.repos ?? [])],
        setupLines: cloudEnvRes?.setup
          ? cloudEnvRes.setup.split(/\r?\n/).filter((line) => line.trim().length > 0).length
          : 0,
        commitEmail: cloudEnvRes?.commitEmail ?? null,
      };

      const cloudNames = cloud.variables;
      const envKeys = buildEnvironmentKeys(process.env, cloudNames);
      const activeId = configRes?.appearance?.themeId ?? null;
      const pluginThemes = configRes?.pluginThemes ?? [];
      const activeTheme =
        activeId === null
          ? null
          : pluginThemes.find(
              (theme) =>
                theme.id === activeId ||
                activeId.endsWith(`:${theme.id}`) ||
                activeId.endsWith(`/${theme.id}`) ||
                activeId.endsWith(`.${theme.id}`),
            ) ?? null;
      const theme: ArsenalTheme = {
        activeId,
        activeName: activeTheme?.name ?? activeId,
        customCount: configRes?.customThemes?.length ?? 0,
        pluginThemeCount: pluginThemes.length,
        platform: configRes?.primaryHostPlatform ?? null,
      };

      const snapshot: ArsenalSnapshot = {
        at: Date.now(),
        refreshMs: Date.now() - started,
        cached: false,
        plugins: {
          total: pluginItems.length,
          enabled: pluginItems.filter((entry) => entry.enabled).length,
          running: pluginItems.filter((entry) => entry.status === "running").length,
          attention: pluginItems.filter((entry) => pluginNeedsAttention(entry.status)).length,
          items: pluginItems,
        },
        providers: {
          total: providerItems.length,
          ready: providerItems.filter((entry) => entry.health === "ok").length,
          attention: providerItems.filter((entry) => providerNeedsAttention(entry.status)).length,
          items: providerItems,
        },
        tools: {
          total: tools.length,
          found: tools.filter((entry) => entry.found).length,
          items: tools,
        },
        environment: {
          count: envKeys.length,
          processCount: envKeys.filter((key) => key.inProcess).length,
          cloudCount: envKeys.filter((key) => key.inCloud).length,
          keys: envKeys,
          cloud,
        },
        theme,
        warnings,
      };
      cache = { at: snapshot.at, snapshot };
      return snapshot;
    })().finally(() => {
      inflight = null;
    });
    return inflight;
  };

  room.rpc.register(rpcContract, {
    arsenal_get: ({ force }) => collectSnapshot(Boolean(force)),
    arsenal_refresh: () => collectSnapshot(true),
  });

  const help = [
    "Arsenal — inventario locale di plugin, provider, CLI, ambiente e configurazione",
    "",
    "Uso:",
    "  room-cli arsenal status [--json]",
    "  room-cli arsenal refresh [--json]",
    "",
    "Zero rete: legge plugin, provider, tool nel PATH, nomi chiavi ambiente (mai i valori), ambiente Cloud e tema attivo.",
  ].join("\n");

  room.cli.register({
    name: "arsenal",
    summary: "Arsenal: inventario locale di plugin, provider, tool CLI, ambiente e tema",
    commands: [
      { name: "status", summary: "Report loadout (cache 60s)", usage: "room-cli arsenal status [--json]" },
      { name: "refresh", summary: "Forza un nuovo inventario locale", usage: "room-cli arsenal refresh [--json]" },
    ],
    async run(argv) {
      const wantsJson = argv.includes("--json");
      const fail = (message: string) => ({
        exitCode: 1,
        ...(wantsJson
          ? { stdout: JSON.stringify({ ok: false, error: { code: "invalid_value", message } }, null, 2) }
          : {}),
        stderr: `${message}\n`,
      });
      try {
        const [subcommand, ...rest] = argv;
        if (!subcommand || subcommand === "help" || subcommand === "--help" || subcommand === "-h") {
          return { exitCode: 0, stdout: help };
        }
        for (const token of rest) {
          if (token !== "--json") return fail(`Opzione sconosciuta: ${token}`);
        }
        if (subcommand === "status" || subcommand === "refresh") {
          const snapshot = await collectSnapshot(subcommand === "refresh");
          return {
            exitCode: 0,
            stdout: wantsJson ? JSON.stringify(snapshot, null, 2) : formatReport(snapshot),
          };
        }
        return fail(`Sottocomando sconosciuto: ${subcommand}. Prova: room-cli arsenal help`);
      } catch (error) {
        return fail(errorMessage(error));
      }
    },
  });

  room.onDispose(() => {
    room.log.info("Arsenal in standby");
  });
}
