# Arsenal — panoramica

Arsenal è l'inventario del loadout: mostra cosa è installato e pronto senza interrogare servizi esterni né consumare crediti.

## Architettura

- `shared/format.ts`: tipi snapshot, health di plugin/provider, raccolta nomi chiave ambiente, ordinamento plugin e report testuale.
- `shared/probe.ts`: probe CLI cross-platform (Windows via `cmd /d /s /c`) con timeout e concorrenza limitata; estrazione versione.
- `server.ts`: raccolta plugin/provider/Cloud/config, probe tool, cache TTL, RPC e CLI.
- `app.tsx`: pannello terminale Ambra CRT con metriche, elenco plugin/provider, toolchain, ambiente e footer tema/nodo.
- `shared/ui.tsx`: Hacker UI Kit condiviso — palette Ambra CRT, header, bottoni, card, pannelli, chip e banner.
- `test/arsenal.test.ts`: test su chiavi ambiente (senza valori), health, ordinamento, versioni e report.

## Privacy

Delle chiavi ambiente vengono salvati e mostrati solo i nomi e la provenienza (`process` / `cloud`). I valori non vengono letti dall'inventario né inclusi in report o JSON.

## RPC

- `arsenal_get({ force? })` → snapshot (cache 60s)
- `arsenal_refresh` → forza un nuovo inventario

## Dati

Nessuno storage persistente: snapshot in memoria con cache breve. I probe CLI sono locali; nessuna chiamata di rete e nessun Cloud Credits.
