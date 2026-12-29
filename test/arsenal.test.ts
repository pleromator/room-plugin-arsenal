import test from "node:test";
import assert from "node:assert/strict";
import {
  buildEnvironmentKeys,
  formatReport,
  healthTag,
  pluginHealth,
  pluginNeedsAttention,
  providerHealth,
  providerNeedsAttention,
  sortPlugins,
  type ArsenalPlugin,
  type ArsenalSnapshot,
} from "../shared/format.ts";
import { extractVersionLine } from "../shared/probe.ts";

function plugin(partial: Partial<ArsenalPlugin> & { id: string }): ArsenalPlugin {
  return {
    name: partial.id,
    version: "0.1.0",
    enabled: true,
    status: "running",
    icon: null,
    provenance: "direct",
    description: null,
    source: "local",
    cliCommand: null,
    schedules: 0,
    services: [],
    capabilities: [],
    ...partial,
  };
}

test("buildEnvironmentKeys unisce processo e cloud senza esporre valori", () => {
  const keys = buildEnvironmentKeys(
    {
      OPENAI_API_KEY: "sk-secret-value",
      GITHUB_TOKEN: "ghp-secret",
      PATH: "/usr/bin",
      EMPTY_TOKEN: "",
      lower_token: "x",
    },
    ["ANTHROPIC_API_KEY", "OPENAI_API_KEY"],
  );
  assert.deepEqual(
    keys.map((key) => [key.name, key.inProcess, key.inCloud]),
    [
      ["ANTHROPIC_API_KEY", false, true],
      ["GITHUB_TOKEN", true, false],
      ["OPENAI_API_KEY", true, true],
    ],
  );
  assert.ok(!JSON.stringify(keys).includes("secret"));
});

test("stato plugin e provider producono health e attenzione coerenti", () => {
  assert.equal(pluginHealth("running"), "ok");
  assert.equal(pluginHealth("degraded"), "warn");
  assert.equal(pluginHealth("error"), "error");
  assert.equal(pluginHealth("disabled"), "unknown");
  assert.equal(pluginNeedsAttention("degraded"), true);
  assert.equal(pluginNeedsAttention("running"), false);
  assert.equal(providerHealth("ready"), "ok");
  assert.equal(providerHealth("expired"), "error");
  assert.equal(providerHealth("unknown"), "unknown");
  assert.equal(providerNeedsAttention("expired"), true);
  assert.equal(healthTag("warn"), "WARN");
});

test("sortPlugins mette prima i plugin utente e poi gli errori", () => {
  const sorted = sortPlugins([
    plugin({ id: "builtin-a", provenance: "builtin", name: "Builtin A" }),
    plugin({ id: "user-error", status: "error", name: "User Error" }),
    plugin({ id: "user-ok", status: "running", name: "User OK" }),
    plugin({ id: "catalog", provenance: "catalog", name: "Catalog" }),
  ]);
  assert.deepEqual(
    sorted.map((item) => item.id),
    ["user-error", "user-ok", "catalog", "builtin-a"],
  );
});

test("extractVersionLine estrae la versione dalla prima riga", () => {
  assert.equal(extractVersionLine("git version 2.45.2.windows.1\n"), "2.45.2");
  assert.equal(extractVersionLine("v24.22.1"), "24.22.1");
  assert.equal(extractVersionLine("", "npm 11.19.1"), "11.19.1");
  assert.equal(extractVersionLine("strumento personalizzato"), "strumento personalizzato");
  assert.equal(extractVersionLine(""), null);
});

test("formatReport stampa sezioni e nomi chiave senza valori", () => {
  const snapshot: ArsenalSnapshot = {
    at: Date.UTC(2026, 0, 2, 12, 0),
    refreshMs: 12,
    cached: false,
    plugins: {
      total: 1,
      enabled: 1,
      running: 1,
      attention: 0,
      items: [plugin({ id: "cockpit", name: "Cockpit", cliCommand: "cockpit", schedules: 0 })],
    },
    providers: {
      total: 1,
      ready: 1,
      attention: 0,
      items: [
        {
          id: "codex",
          name: "Codex",
          status: "ready",
          accountEmail: "me@example.test",
          planLabel: "pro",
          version: "1.0.0",
          message: null,
          health: "ok",
        },
      ],
    },
    tools: {
      total: 2,
      found: 1,
      items: [
        { id: "git", command: "git", label: "Git", found: true, version: "2.45.2", detail: null },
        { id: "jq", command: "jq", label: "jq", found: false, version: null, detail: "non nel PATH" },
      ],
    },
    environment: {
      count: 1,
      processCount: 1,
      cloudCount: 0,
      keys: [{ name: "OPENAI_API_KEY", inProcess: true, inCloud: false }],
      cloud: {
        ready: true,
        signedIn: true,
        email: "me@example.test",
        plan: "pro",
        syncState: "synced",
        macAccessLevel: "full",
        variables: [],
        mcp: ["github"],
        repos: ["owner/app"],
        setupLines: 2,
        commitEmail: "me@example.test",
      },
    },
    theme: {
      activeId: "amber-crt",
      activeName: "Ambra CRT",
      customCount: 0,
      pluginThemeCount: 1,
      platform: "win32",
    },
    warnings: [],
  };
  const report = formatReport(snapshot);
  assert.match(report, /CLOUDROOM ARSENAL/);
  assert.match(report, /PLUGIN 1 · abilitati 1 · running 1/);
  assert.match(report, /\[OK\] cockpit v0\.1\.0/);
  assert.match(report, /OPENAI_API_KEY · process/);
  assert.ok(!report.includes("sk-secret"));
});
