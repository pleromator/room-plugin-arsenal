// Arsenal — probe locali dei tool CLI, senza rete e senza dipendenze.
import { execFile } from "node:child_process";
import type { ArsenalTool } from "./format.ts";

export interface ToolDef {
  id: string;
  command: string;
  label: string;
  args: string[];
}

export function extractVersionLine(stdout: string, stderr = ""): string | null {
  const output = [stdout, stderr].filter((part) => part.trim().length > 0).join("\n");
  const line = output
    .split(/\r?\n/)
    .map((item) => item.trim())
    .find((item) => item.length > 0);
  if (!line) return null;
  const version = /(?:v)?(\d+\.\d+(?:\.\d+)?(?:[-+][0-9A-Za-z.-]+)?)/.exec(line);
  if (version?.[1]) return version[1];
  const clean = line.replace(/\s+/g, " ");
  return clean.length > 56 ? `${clean.slice(0, 55)}…` : clean;
}

function probeOne(def: ToolDef, timeoutMs = 2500): Promise<ArsenalTool> {
  return new Promise((resolve) => {
    const windows = process.platform === "win32";
    const command = windows ? process.env.ComSpec || "cmd.exe" : def.command;
    const args = windows ? ["/d", "/s", "/c", `${def.command} ${def.args.join(" ")}`] : def.args;
    execFile(
      command,
      args,
      { timeout: timeoutMs, windowsHide: true, maxBuffer: 128 * 1024, encoding: "utf8" },
      (error, stdout, stderr) => {
        if (error) {
          const code = (error as NodeJS.ErrnoException).code;
          resolve({
            id: def.id,
            command: def.command,
            label: def.label,
            found: false,
            version: null,
            detail: code === "ENOENT" ? "non nel PATH" : "non disponibile",
          });
          return;
        }
        const version = extractVersionLine(String(stdout ?? ""), String(stderr ?? ""));
        resolve({
          id: def.id,
          command: def.command,
          label: def.label,
          found: true,
          version,
          detail: version ? null : "versione n/d",
        });
      },
    );
  });
}

export async function probeTools(defs: ToolDef[], concurrency = 4): Promise<ArsenalTool[]> {
  const results: (ArsenalTool | null)[] = new Array(defs.length).fill(null);
  let nextIndex = 0;
  const worker = async () => {
    for (;;) {
      const index = nextIndex;
      nextIndex += 1;
      if (index >= defs.length) return;
      const def = defs[index];
      if (!def) continue;
      results[index] = await probeOne(def);
    }
  };
  await Promise.all(Array.from({ length: Math.min(Math.max(1, concurrency), Math.max(1, defs.length)) }, () => worker()));
  return results.filter((item): item is ArsenalTool => item !== null);
}

