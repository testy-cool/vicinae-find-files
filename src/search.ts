import { spawn } from "node:child_process";
import { existsSync, lstatSync, readFileSync } from "node:fs";
import { homedir } from "node:os";
import { basename, dirname, join } from "node:path";

const ignored = [
  "Backups", "backups", ".git", "node_modules", ".venv",
  "target", "dist", "__pycache__", ".cache", "Cache", "Caches", "Code Cache", "GPUCache",
];
const excluded = new Set(ignored);
const maxRows = 80;
const maxCandidates = 96;

export type Hit = { path: string; kind: "file" | "folder" | "link"; rank: number };
export type Results = { hits: Hit[]; partial: boolean };

// plocate treats some patterns as whole-path globs, even after "--".
function literal(term: string) {
  const escaped = term.replace(/[\\*?\[\]]/g, "\\$&");
  return escaped === term ? term : `*${escaped}*`;
}

export function command(root: string, terms: string[], live: boolean) {
  if (!live) return {
    tool: "/usr/bin/plocate",
    args: ["-0", "-i", "--", literal(root + "/"), ...terms.map(literal)],
  };
  const longest = terms.reduce((a, b) => a.length >= b.length ? a : b);
  return {
    tool: existsSync("/usr/bin/fdfind") ? "/usr/bin/fdfind" : "/usr/bin/fd",
    args: [
      "--hidden", "--no-ignore", "--threads", "2", "--one-file-system",
      "--type", "file", "--type", "directory", "--type", "symlink", "--print0",
      "--full-path", "--fixed-strings", "--ignore-case",
      ...ignored.flatMap(name => ["--exclude", name]), "--", longest, root,
    ],
  };
}

// A stale index may reference a directory since replaced by a link or mount.
// Cache each parent check for this query only.
function localDirectory() {
  const home = homedir();
  const mounts = new Set(readFileSync("/proc/self/mountinfo", "utf8").trim().split("\n")
    .map(line => line.split(" ")[4].replace(/\\([0-7]{3})/g, (_, n) => String.fromCharCode(parseInt(n, 8)))));
  const checked = new Map<string, boolean>([["/", true]]);
  function check(dir: string): boolean {
    const known = checked.get(dir);
    if (known !== undefined) return known;
    const homeOrAncestor = dir === home || home.startsWith(dir + "/");
    const valid = (homeOrAncestor || !mounts.has(dir)) && check(dirname(dir)) &&
      !!lstatSync(dir, { throwIfNoEntry: false })?.isDirectory();
    checked.set(dir, valid);
    return valid;
  }
  return { check, mounts };
}

export function searchFolders(home: string, setting: string): string[] {
  const local = localDirectory();
  const names = new Set(["Home"]);
  for (const raw of setting.split(",")) {
    const name = raw.trim();
    if (!name || name === "." || name === ".." || name.includes("/") || excluded.has(name)) continue;
    try {
      if (local.check(join(home, name))) names.add(name);
    } catch {
      // Unreadable folders do not belong in the picker.
    }
  }
  return [...names];
}

export async function search(root: string, query: string, live: boolean, signal: AbortSignal): Promise<Results> {
  const hits: Hit[] = [];
  if (!query.trim() || (!live && query.trim().length < 3) || signal.aborted) return { hits, partial: false };
  if (query.length > 1024 || query.includes("\0")) throw new Error("Use a shorter, valid path.");
  const terms = query.toLowerCase().trim().split(/\s+/);
  const local = localDirectory();
  if (!local.check(root)) throw new Error("Search folder unavailable or mounted separately.");

  function collect(path: string) {
    if (!path.startsWith(root + "/") || path.slice(root.length + 1).split("/").some(part => excluded.has(part))) return;
    const lower = path.toLowerCase();
    if (!terms.every(term => lower.includes(term))) return;
    try {
      if (local.mounts.has(path) || !local.check(dirname(path))) return;
      const stat = lstatSync(path, { throwIfNoEntry: false });
      if (!stat) return;
      const kind = stat.isSymbolicLink() ? "link" : stat.isDirectory() ? "folder" : stat.isFile() ? "file" : null;
      if (!kind) return;
      const name = basename(lower);
      const rank = terms.includes(name) || name === terms.join(" ") ? 0
        : terms.every(term => name.includes(term)) ? 1
        : terms.some(term => name.includes(term)) ? 2 : 3;
      hits.push({ path, kind, rank });
    } catch {
      // Ignore inaccessible or disappearing entries.
    }
  }

  const { tool, args } = command(root, terms, live);
  return new Promise((resolve, reject) => {
    const child = spawn(tool, args, { stdio: ["ignore", "pipe", "pipe"] });
    let pending = "";
    let diagnostic = "";
    let bytes = 0;
    let done = false;
    const timer = setTimeout(() => finish(true), live ? 8000 : 2500);
    const cancel = () => finish(true);
    signal.addEventListener("abort", cancel, { once: true });

    function finish(partial = false, error?: string) {
      if (done) return;
      done = true;
      clearTimeout(timer);
      signal.removeEventListener("abort", cancel);
      if (partial) child.kill();
      if (error) return reject(new Error(error));
      hits.sort((a, b) => a.rank - b.rank || a.path.length - b.path.length || a.path.localeCompare(b.path));
      resolve({ hits: hits.slice(0, maxRows), partial: partial || hits.length > maxRows });
    }

    child.stderr.setEncoding("utf8").on("data", chunk => {
      diagnostic = (diagnostic + chunk).slice(0, 240);
    });
    child.stdout.setEncoding("utf8").on("data", (chunk: string) => {
      if (done) return;
      bytes += Buffer.byteLength(chunk);
      const paths = (pending + chunk).split("\0");
      pending = paths.pop()!;
      for (const raw of paths) {
        collect(raw.replace(/\/$/, ""));
        if (hits.length >= maxCandidates) return finish(true);
      }
      if (bytes >= 16 * 1024 * 1024) finish(true);
    });
    child.once("error", err => finish(false, err.message));
    child.once("close", code => {
      if (code === 0 || (!live && code === 1 && !diagnostic)) finish();
      else finish(false, diagnostic.trim() || `${basename(tool)} failed (${code})`);
    });
  });
}
