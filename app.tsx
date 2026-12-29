// Arsenal — inventario loadout in stile terminale ambra.
import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  definePluginApp,
  experimental_copyToClipboard,
  experimental_saveFile,
  useRpc,
} from "@cloudroom-dev/plugin-sdk/app";
import type { rpcContract } from "./server";
import {
  formatClock,
  formatDay,
  formatRelative,
  formatReport,
  healthTag,
  pluginHealth,
  type ArsenalHealth,
  type ArsenalSnapshot,
} from "./shared/format";
import { UI as C, UI_CSS, TermButton, PanelHeader, PluginHeader, Banner, Chip, Led, HeroMetric, SegmentedBar, EmptyState, ErrorBox, LoadLine, StatusStrip, ShortcutHelp, useHotkeys, useBootOnce } from "./shared/ui";

const PROVENANCE_LABELS: Record<string, string> = {
  direct: "diretto",
  catalog: "catalogo",
  builtin: "builtin",
};

function healthColor(health: ArsenalHealth): string {
  if (health === "ok") return C.ok;
  if (health === "warn") return C.warn;
  if (health === "error") return C.error;
  return C.dim;
}

function ArsenalPage() {
  const rpc = useRpc<typeof rpcContract>();
  const [snapshot, setSnapshot] = useState<ArsenalSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const [flash, setFlash] = useState<string | null>(null);
  const [showHelp, setShowHelp] = useState(false);
  const [highlightProvider, setHighlightProvider] = useState<string | null>(null);
  const providerRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const highlightTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const boot = useBootOnce();

  const load = useCallback(
    async (force: boolean) => {
      try {
        setRefreshing(true);
        const next = force
          ? await rpc.call("arsenal_refresh", null)
          : await rpc.call("arsenal_get", { force: false });
        setSnapshot(next);
        setError(null);
      } catch (err) {
        setError(err instanceof Error ? err.message : String(err));
      } finally {
        setLoading(false);
        setRefreshing(false);
      }
    },
    [rpc],
  );

  useEffect(() => {
    void load(false);
  }, [load]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!flash) return;
    const timer = setTimeout(() => setFlash(null), 3000);
    return () => clearTimeout(timer);
  }, [flash]);

  useEffect(() => {
    return () => {
      if (highlightTimer.current) clearTimeout(highlightTimer.current);
    };
  }, []);

  const report = useMemo(() => (snapshot ? formatReport(snapshot) : ""), [snapshot]);

  const copyReport = async () => {
    if (!report) return;
    const ok = await experimental_copyToClipboard({ text: report });
    setFlash(ok ? "Report Arsenal copiato negli appunti." : "Copia non riuscita.");
  };

  const copyError = async () => {
    if (!error) return;
    const ok = await experimental_copyToClipboard({ text: error });
    setFlash(ok ? "Errore copiato negli appunti." : "Copia non riuscita.");
  };

  const downloadReport = async () => {
    if (!report) return;
    const result = await experimental_saveFile({
      fileName: `arsenal-${formatDay(now)}-${formatClock(now).replaceAll(":", "")}.loadout`,
      blob: new Blob([report], { type: "text/plain;charset=utf-8" }),
    });
    setFlash(result === "started" ? "Loadout salvato." : "Salvataggio non riuscito.");
  };

  const jumpToProvider = (id: string) => {
    setHighlightProvider(id);
    const node = providerRefs.current[id];
    if (node) {
      const reduce =
        typeof window !== "undefined" && window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      node.scrollIntoView({ behavior: reduce ? "auto" : "smooth", block: "center" });
    }
    if (highlightTimer.current) clearTimeout(highlightTimer.current);
    highlightTimer.current = setTimeout(() => setHighlightProvider(null), 1400);
  };

  const plugins = snapshot?.plugins;
  const providers = snapshot?.providers;
  const tools = snapshot?.tools;
  const environment = snapshot?.environment;
  const cloud = environment?.cloud;
  const theme = snapshot?.theme;
  const statusColor = error ? C.error : loading || refreshing ? C.warn : C.ok;
  const userPlugins = plugins ? plugins.items.filter((item) => item.provenance !== "builtin").length : 0;
  const builtinPlugins = plugins ? plugins.items.length - userPlugins : 0;
  const envKeys = environment?.keys.slice(0, 64) ?? [];
  const pluginPct = plugins && plugins.total > 0 ? (plugins.running / plugins.total) * 100 : 0;
  const toolPct = tools && tools.total > 0 ? (tools.found / tools.total) * 100 : 0;
  const providerPct = providers && providers.total > 0 ? (providers.ready / providers.total) * 100 : 0;
  useHotkeys({
    onRefresh: () => {
      if (!loading && !refreshing) void load(true);
    },
    onEscape: () => {
      setShowHelp(false);
      setHighlightProvider(null);
    },
    onHelp: () => setShowHelp((value) => !value),
  });

  const rackSlots = Array.from({ length: 8 }, (_, index) => {
    const provider = providers?.items[index];
    if (!provider) return null;
    const tone = healthColor(provider.health);
    return {
      id: provider.id,
      name: provider.name,
      tone,
      active: provider.health === "ok",
      load: provider.health === "ok" ? 100 : provider.health === "warn" ? 55 : provider.health === "error" ? 28 : 12,
    };
  });

  return (
    <div className="hx-root h-full min-h-0 flex-1 overflow-y-auto font-mono" style={{ background: C.bg, color: C.ink }}>
      <style>{UI_CSS}</style>
      <div className={`${boot ? "hx-boot " : ""}mx-auto w-full max-w-6xl px-4 pb-12 pt-4 md:px-6`}>
        <PluginHeader
          eyebrow="// cloudroom loadout · inventario locale zero rete"
          title="Arsenal"
          subtitle="Plugin, provider, tool e chiavi. Solo presenza, mai segreti."
          clock={formatClock(now)}
          statusColor={statusColor}
          statusPulse={Boolean(loading || refreshing || error)}
          statusLabel={error ? "degradato" : loading || refreshing ? "boot" : "pronto"}
          statusMeta={
            snapshot
              ? `${snapshot.refreshMs}ms${snapshot.cached ? " cache" : ""} · ${formatRelative(snapshot.at, now)}`
              : "mai caricato"
          }
          actions={
            <>
              <TermButton onClick={() => void load(true)} disabled={loading || refreshing}>
                {refreshing ? "Rileggo…" : "Aggiorna"}
              </TermButton>
              <TermButton onClick={() => void copyReport()} disabled={!snapshot}>
                Copia report
              </TermButton>
              <TermButton onClick={() => void downloadReport()} disabled={!snapshot}>
                Scarica .loadout
              </TermButton>
            </>
          }
        />

        <StatusStrip
          items={[
            `inventario ${snapshot ? formatClock(snapshot.at) : "—"}`,
            `fonte ${snapshot?.cached ? "cache" : "live"}`,
            "zero rete",
            `nodo ${theme?.platform ?? "n/d"}`,
          ]}
          warnings={snapshot?.warnings.length ?? 0}
          warningDetail={snapshot?.warnings.join(" · ")}
          busy={refreshing ? "rileggo il loadout…" : loading ? "carico…" : null}
        />
        <ShortcutHelp
          open={showHelp}
          items={["r aggiorna", "esc chiudi", "? help"]}
        />

        {error ? (
          <ErrorBox
            className="mt-4"
            title="Arsenal non raggiungibile"
            detail={error}
            actions={
              <>
                <TermButton onClick={() => void load(true)}>Riprova</TermButton>
                <TermButton onClick={() => void copyError()}>Copia errore</TermButton>
              </>
            }
          />
        ) : null}

        {flash ? (
          <Banner tone="ok" className="mt-4">
            {flash}
          </Banner>
        ) : null}

        {loading && !snapshot ? (
          <div className="mt-4">
            <LoadLine label="leggo il loadout locale…" />
          </div>
        ) : null}

        <section className="hx-hero-grid" aria-label="Panoramica">
          <HeroMetric
            kicker="provider pronti · inventario locale"
            value={String(providers?.ready ?? 0)}
            unit={`/ ${providers?.total ?? 0} pronti`}
            tone={(providers?.attention ?? 0) > 0 ? C.warn : C.ink}
            tag={
              providers && providers.total > 0 && providers.attention === 0
                ? "tutti pronti"
                : `${providers?.attention ?? 0} da controllare`
            }
            tagColor={providers && providers.total > 0 && providers.attention === 0 ? C.ok : C.warn}
            sub={
              <>
                plugin {plugins?.running ?? 0}/{plugins?.total ?? 0} running · {plugins?.enabled ?? 0} abilitati ·{" "}
                {plugins?.attention ?? 0} attenzione · tool {tools?.found ?? 0}/{tools?.total ?? 0} ·{" "}
                {environment?.count ?? 0} chiavi ambiente · {userPlugins} utente / {builtinPlugins} builtin
              </>
            }
          >
            <div className="mb-2 flex items-baseline justify-between gap-2 text-[9px] uppercase tracking-[0.14em]" style={{ color: C.dim }}>
              <span>rack provider · prime 8 unità</span>
              <span style={{ color: providerPct >= 80 ? C.ok : providerPct >= 50 ? C.warn : C.error }}>
                {Math.round(providerPct)}% pronti
              </span>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="hx-rack" role="img" aria-label="Rack stato provider">
                {rackSlots.map((slot, index) => (
                  <button
                    key={slot?.id ?? `empty-${index}`}
                    type="button"
                    disabled={!slot}
                    onClick={() => {
                      if (slot) jumpToProvider(slot.id);
                    }}
                    className={`hx-slot ${slot?.active ? "active" : ""}`}
                    title={slot ? `Apri provider ${slot.name}` : "slot vuoto"}
                    aria-label={slot ? `Apri provider ${slot.name}` : "slot vuoto"}
                  >
                    <span
                      aria-hidden="true"
                      className={slot?.active ? "hx-pulse inline-block" : "inline-block"}
                      style={{
                        width: 5,
                        height: 5,
                        background: slot ? slot.tone : C.faint,
                        boxShadow: slot?.active ? `0 0 6px ${slot.tone}` : "none",
                      }}
                    />
                    <div className="slotbar">
                      <i style={{ width: `${slot?.load ?? 0}%`, background: slot ? slot.tone : C.faint }} />
                    </div>
                  </button>
                ))}
              </div>
              <div className="min-w-0 text-[9px] leading-relaxed" style={{ color: C.dim }}>
                <div>
                  <span style={{ color: C.ok }}>●</span> {providers?.ready ?? 0} pronti ·{" "}
                  <span style={{ color: C.warn }}>●</span> {providers?.attention ?? 0} attenzione
                </div>
                <div className="mt-1" style={{ color: C.faint }}>
                  {providers && providers.total > 8 ? `+${providers.total - 8} provider nel pannello` : "slot pieni dai provider letti"}
                </div>
                <div className="mt-1" style={{ color: C.faint }}>
                  led pulse 1.4s · hover 120ms
                </div>
              </div>
            </div>
            <div className="hx-spark-foot">
              <span>plugin {Math.round(pluginPct)}% running</span>
              <span>tool {Math.round(toolPct)}% nel PATH</span>
              <span>zero rete</span>
              <span>{snapshot ? `${snapshot.refreshMs}ms${snapshot.cached ? " cache" : ""}` : "—"}</span>
            </div>
          </HeroMetric>

          <aside className="hx-aside" aria-label="Stato rapido">
            <div className="grid grid-cols-[78px_1fr_auto] items-center gap-2.5 border-b px-0 py-2.5" style={{ borderColor: C.lineSoft }}>
              <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.dim }}>plugin</div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span key={plugins?.running ?? 0} className="hx-change text-[14px] font-bold tabular-nums" style={{ color: (plugins?.attention ?? 0) > 0 ? C.warn : C.ok }}>
                    {plugins?.running ?? 0}
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.12em]" style={{ color: C.faint }}>
                    / {plugins?.total ?? 0}
                  </span>
                </div>
                <SegmentedBar
                  className="mt-1"
                  percent={pluginPct}
                  color={(plugins?.attention ?? 0) > 0 ? C.warn : C.ok}
                  threshold={null}
                  height={5}
                  segments={20}
                />
              </div>
              <div className="text-right text-[9px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>
                {plugins?.attention ?? 0} att.
              </div>
            </div>
            <div className="grid grid-cols-[78px_1fr_auto] items-center gap-2.5 border-b px-0 py-2.5" style={{ borderColor: C.lineSoft }}>
              <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.dim }}>tool cli</div>
              <div className="min-w-0">
                <div className="flex items-baseline gap-1.5">
                  <span key={tools?.found ?? 0} className="hx-change text-[14px] font-bold tabular-nums" style={{ color: (tools?.found ?? 0) === (tools?.total ?? 0) ? C.ok : C.ink }}>
                    {tools?.found ?? 0}
                  </span>
                  <span className="text-[9px] uppercase tracking-[0.12em]" style={{ color: C.faint }}>
                    / {tools?.total ?? 0}
                  </span>
                </div>
                <SegmentedBar
                  className="mt-1"
                  percent={toolPct}
                  color={(tools?.found ?? 0) === (tools?.total ?? 0) ? C.ok : C.ink}
                  threshold={null}
                  height={5}
                  segments={20}
                />
              </div>
              <div className="text-right text-[9px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>
                nel path
              </div>
            </div>
            <div className="grid grid-cols-[78px_1fr_auto] items-center gap-2.5 border-b px-0 py-2.5" style={{ borderColor: C.lineSoft }}>
              <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.dim }}>ambiente</div>
              <div key={environment?.count ?? 0} className="hx-change text-[14px] font-bold tabular-nums" style={{ color: C.ink }}>
                {environment?.count ?? 0}
                <span className="ml-1 text-[9px] font-normal uppercase tracking-[0.12em]" style={{ color: C.faint }}>chiavi</span>
              </div>
              <div className="text-right text-[9px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>
                {environment?.processCount ?? 0} proc · {environment?.cloudCount ?? 0} cloud
              </div>
            </div>
            <div className="grid grid-cols-[78px_1fr_auto] items-center gap-2.5 border-b px-0 py-2.5" style={{ borderColor: C.lineSoft }}>
              <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.dim }}>tema</div>
              <div className="min-w-0 truncate text-[14px] font-bold" style={{ color: C.ink }} title={theme?.activeName ?? undefined}>
                {theme?.activeName ?? "n/d"}
              </div>
              <div className="text-right text-[9px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>
                {theme?.customCount ?? 0} custom
              </div>
            </div>
          </aside>
        </section>

        <section className="hx-section mt-4">
          <PanelHeader
            title="plugin"
            count={`${plugins?.total ?? 0} · ${userPlugins} utente`}
            action={
              <span className="text-[9px] uppercase tracking-[0.14em]" style={{ color: C.faint }}>
                enabled {plugins?.enabled ?? 0} · attention {plugins?.attention ?? 0}
              </span>
            }
          />
          {loading ? (
            <div className="py-3">
              <LoadLine label="leggo il loadout…" />
            </div>
          ) : !plugins || plugins.items.length === 0 ? (
            <EmptyState
              title="NESSUN PLUGIN"
              message="Nessun plugin installato nel nodo."
              command="room-cli plugin list --json"
            />
          ) : (
            <div>
              {plugins.items.map((entry) => {
                const health = pluginHealth(entry.status);
                const tone = healthColor(health);
                const extras = [
                  entry.schedules > 0 ? `${entry.schedules} schedule` : "",
                  entry.services.length > 0 ? `${entry.services.length} servizi` : "",
                  entry.cliCommand ? `cli ${entry.cliCommand}` : "",
                  entry.capabilities.length > 0 ? `${entry.capabilities.length} cap` : "",
                ].filter(Boolean);
                return (
                  <div
                    key={entry.id}
                    className="hx-row flex items-start gap-3 border-b px-0 py-2.5"
                    style={{ borderColor: C.lineSoft, borderLeft: `2px solid ${tone}` }}
                  >
                    <Led color={tone} pulse={entry.status === "running" && entry.enabled} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[11px] font-semibold" style={{ color: C.ink }}>
                          {entry.name}
                        </span>
                        <span className="text-[9px]" style={{ color: C.faint }}>
                          {entry.id} · v{entry.version}
                        </span>
                        <span
                          className="text-[9px] font-bold uppercase tracking-[0.1em]"
                          style={{ color: tone }}
                        >
                          {healthTag(health)} {entry.status}
                        </span>
                        <Chip
                          label={PROVENANCE_LABELS[entry.provenance] ?? entry.provenance}
                          color={entry.provenance === "builtin" ? C.faint : C.ink}
                        />
                        {!entry.enabled ? <Chip label="off" color={C.dim} /> : null}
                        {entry.icon ? (
                          <span className="text-[9px]" style={{ color: C.faint }}>
                            icona {entry.icon}
                          </span>
                        ) : null}
                      </div>
                      {entry.description ? (
                        <div className="mt-0.5 truncate text-[11px]" style={{ color: C.dim }} title={entry.description}>
                          {entry.description}
                        </div>
                      ) : null}
                      <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] uppercase tracking-[0.08em]" style={{ color: C.faint }}>
                        <span>{entry.source}</span>
                        {extras.length > 0 ? <span>· {extras.join(" · ")}</span> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <section className="hx-section mt-4">
          <PanelHeader
            title="provider · inventario"
            count={`${providers?.ready ?? 0}/${providers?.total ?? 0} pronti`}
            action={
              <span className="text-[9px] uppercase tracking-[0.14em]" style={{ color: C.faint }}>
                attention {providers?.attention ?? 0}
              </span>
            }
          />
          {!providers || providers.items.length === 0 ? (
            <EmptyState
              title="NESSUN PROVIDER"
              message="Nessun provider configurato in Cloudroom."
              command="room-cli arsenal status --json"
            />
          ) : (
            <div>
              {providers.items.map((provider) => {
                const tone = healthColor(provider.health);
                return (
                  <div
                    key={provider.id}
                    ref={(element) => {
                      providerRefs.current[provider.id] = element;
                    }}
                    className={`${provider.id === highlightProvider ? "hx-row-selected " : ""}hx-row flex items-start gap-3 border-b px-0 py-2.5`}
                    style={{ borderColor: C.lineSoft, borderLeft: `2px solid ${tone}` }}
                  >
                    <Led color={tone} pulse={provider.health === "ok"} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                        <span className="text-[11px] font-semibold" style={{ color: C.ink }}>
                          {provider.name}
                        </span>
                        <span className="text-[9px]" style={{ color: C.faint }}>
                          {provider.id}
                        </span>
                        <span className="text-[9px] font-bold uppercase tracking-[0.1em]" style={{ color: tone }}>
                          {provider.health === "unknown" ? "—" : healthTag(provider.health)} {provider.status}
                        </span>
                        {provider.version ? (
                          <span className="text-[9px]" style={{ color: C.faint }}>
                            v{provider.version}
                          </span>
                        ) : null}
                      </div>
                      <div className="mt-0.5 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[11px]" style={{ color: C.dim }}>
                        {provider.planLabel ? <span>piano {provider.planLabel}</span> : null}
                        {provider.accountEmail ? <span>{provider.accountEmail}</span> : null}
                        {provider.message ? <span style={{ color: tone }}>{provider.message}</span> : null}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>

        <div className="mt-4 grid gap-4 lg:grid-cols-2">
          <section className="hx-section pt-3">
            <PanelHeader title="toolchain" count={`${tools?.found ?? 0}/${tools?.total ?? 0} trovati`} />
            {!tools || tools.items.length === 0 ? (
              <EmptyState
                title="NESSUN TOOL"
                message="Nessun tool CLI rilevato nel PATH."
                command="room-cli arsenal status"
              />
            ) : (
              <div>
                {tools.items.map((tool) => {
                  const tone = tool.found ? C.ok : C.dim;
                  return (
                    <div
                      key={tool.id}
                      className="hx-row flex items-center gap-3 border-b px-0 py-2"
                      style={{ borderColor: C.lineSoft, borderLeft: `2px solid ${tone}` }}
                    >
                      <Led color={tone} />
                      <span className="w-10 shrink-0 text-[9px] font-bold uppercase tracking-[0.1em]" style={{ color: tone }}>
                        {tool.found ? "OK" : "--"}
                      </span>
                      <span className="w-24 shrink-0 truncate text-[11px]" style={{ color: C.ink }} title={tool.label}>
                        {tool.label}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11px]" style={{ color: C.dim }}>
                        {tool.found
                          ? `${tool.command}${tool.version ? ` · ${tool.version}` : ""}`
                          : `${tool.command} · ${tool.detail ?? "non trovato"}`}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          <section className="hx-section pt-3">
            <PanelHeader
              title="ambiente"
              count={`${environment?.count ?? 0} chiavi`}
              action={
                <span className="text-[9px] uppercase tracking-[0.14em]" style={{ color: C.faint }}>
                  solo nomi
                </span>
              }
            />
            <div className="space-y-3 py-3">
              {cloud ? (
                <div className="text-[11px]" style={{ color: C.dim }}>
                  <div style={{ color: cloud.signedIn ? C.ink : C.warn }}>
                    Cloud {cloud.signedIn ? cloud.email ?? "connesso" : "non connesso"}
                    {cloud.plan ? ` · piano ${cloud.plan}` : ""}
                    {cloud.syncState ? ` · sync ${cloud.syncState}` : ""}
                    {cloud.macAccessLevel ? ` · mac ${cloud.macAccessLevel}` : ""}
                  </div>
                  <div className="mt-1" style={{ color: C.faint }}>
                    {cloud.variables.length} variabili cloud · {cloud.mcp.length} MCP · {cloud.repos.length} repo ·{" "}
                    {cloud.setupLines} righe setup
                    {cloud.commitEmail ? ` · commit ${cloud.commitEmail}` : ""}
                  </div>
                </div>
              ) : null}

              <div>
                <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.faint }}>
                  chiavi rilevate
                </div>
                {envKeys.length === 0 ? (
                  <EmptyState
                    title="NESSUNA CHIAVE"
                    message="Nessuna chiave ambiente rilevata."
                    command="room-cli arsenal status"
                    className="hx-m0 mt-2"
                  />
                ) : (
                  <div className="mt-1.5 flex flex-wrap gap-1.5">
                    {envKeys.map((key) => (
                      <span
                        key={key.name}
                        className="inline-flex items-center gap-1 border px-1.5 py-0.5 text-[9px]"
                        style={{ borderColor: C.line, color: C.ink }}
                        title={`${key.name}${key.inProcess ? " · processo" : ""}${key.inCloud ? " · cloud" : ""}`}
                      >
                        {key.name}
                        <span style={{ color: C.faint }}>
                          {[key.inProcess ? "proc" : "", key.inCloud ? "cloud" : ""].filter(Boolean).join("+")}
                        </span>
                      </span>
                    ))}
                  </div>
                )}
                {(environment?.keys.length ?? 0) > envKeys.length ? (
                  <div className="mt-1.5 text-[9px]" style={{ color: C.faint }}>
                    +{(environment?.keys.length ?? 0) - envKeys.length} altre chiavi nel report
                  </div>
                ) : null}
              </div>

              {(cloud?.mcp.length ?? 0) > 0 || (cloud?.repos.length ?? 0) > 0 ? (
                <div className="space-y-2">
                  {(cloud?.mcp.length ?? 0) > 0 ? (
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.faint }}>
                        mcp cloud
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {cloud?.mcp.map((name) => (
                          <Chip key={name} label={name} color={C.dim} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                  {(cloud?.repos.length ?? 0) > 0 ? (
                    <div>
                      <div className="text-[9px] uppercase tracking-[0.16em]" style={{ color: C.faint }}>
                        repo cloud
                      </div>
                      <div className="mt-1.5 flex flex-wrap gap-1.5">
                        {cloud?.repos.map((name) => (
                          <Chip key={name} label={name} color={C.dim} />
                        ))}
                      </div>
                    </div>
                  ) : null}
                </div>
              ) : null}
            </div>
          </section>
        </div>

        <footer className="mt-4 flex flex-wrap items-center justify-between gap-2 text-[9px] uppercase tracking-[0.16em]" style={{ color: C.faint }}>
          <span>
            tema {theme?.activeName ?? "n/d"}
            {theme?.customCount ? ` · ${theme.customCount} custom` : ""}
            {theme?.pluginThemeCount ? ` · ${theme.pluginThemeCount} plugin` : ""} · nodo {theme?.platform ?? "n/d"}
          </span>
          <span>
            {snapshot
              ? `inventario ${formatClock(snapshot.at)}${snapshot.cached ? " · cache" : ""} · zero rete`
              : "nessun inventario"}
            {" · "}r aggiorna · ? help
          </span>
        </footer>
      </div>
    </div>
  );
}

export default definePluginApp((app) => {
  app.slots.navPanel({
    id: "arsenal",
    title: "Arsenal",
    icon: "Toolbox",
    path: "arsenal",
    component: ArsenalPage,
  });
});
