# Arsenal

Inventario locale del loadout Cloudroom: plugin installati, provider, tool CLI nel PATH, chiavi ambiente (solo nomi), ambiente Cloud e tema attivo. Zero rete, zero Cloud Credits.

- **Icona:** `Toolbox`
- **Pannello:** `arsenal`
- **CLI:** `room-cli arsenal`
- **Tema:** terminale Ambra CRT, scanline CRT · UI kit condiviso (`shared/ui.tsx`)

## Cosa inventaria

- **Plugin:** `plugins.list()` con stato, versione, provenienza (`direct`/`catalog`/`builtin`), servizi, schedule, CLI e capability
- **Provider:** `system.providerStates()` con stato, piano, account, versione e messaggio
- **Tool CLI:** probe con timeout di `git`, `node`, `npm`, `pnpm`, `bun`, `python`, `uv`, `gh`, `rg`, `jq`, `curl`, `docker`, `claude`, `codex`
- **Ambiente:** nomi delle chiavi ambiente rilevate nel processo e nell'ambiente Cloud; **mai i valori**, più variabili Cloud, MCP, repo e righe di setup
- **Tema e nodo:** tema attivo (es. Ambra CRT), temi custom/plugin e piattaforma host

Cache: **60s**. Ogni probe CLI ha timeout 2,5s e concorrenza 4.

## Pannello

- Contatori: plugin running/totali, provider pronti, tool trovati, chiavi ambiente
- Sezione plugin ordinata: plugin utente prima, poi builtin; errori/attenzione in cima
- Sezione provider con LED di stato
- Sezione toolchain e ambiente affiancate
- Copia report e download `.loadout`

## CLI

```bash
room-cli arsenal status [--json]   # usa cache 60s
room-cli arsenal refresh [--json]  # forza nuovo inventario
```

## Sviluppo

```bash
npx tsc --noEmit
npm test
```

Installazione sul PC da `~/room-plugin-arsenal` con `~/.local/bin/room-cli plugin install . --yes`; reload con `~/.local/bin/room-cli plugin reload arsenal`. Dopo modifiche UI/icona, ricaricare la finestra di Cloudroom.
