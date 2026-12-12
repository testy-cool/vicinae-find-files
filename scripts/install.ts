import { copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync, renameSync, rmSync } from "node:fs";
import { homedir } from "node:os";
import { isAbsolute, join } from "node:path";

const data = process.env.XDG_DATA_HOME;
const root = join(data && isAbsolute(data) ? data : join(homedir(), ".local/share"), "vicinae");
const target = join(root, "extensions", "find-files");
const existing = lstatSync(target, { throwIfNoEntry: false });
if (existing) {
  if (!existing.isDirectory()) throw new Error(`Refusing to replace ${target}`);
  const manifest = JSON.parse(readFileSync(join(target, "package.json"), "utf8"));
  if (manifest.author !== "testycool" || manifest.name !== "find-files") {
    throw new Error(`A different extension already uses ${target}`);
  }
}

// Vicinae watches extensions/. Keep incomplete packages and backups outside it.
mkdirSync(join(root, "extensions"), { recursive: true });
const staging = mkdtempSync(join(root, ".find-files-"));
let backup: string | undefined;
try {
  mkdirSync(join(staging, "assets"));
  for (const file of ["package.json", "find-files.js", "assets/icon.svg"]) {
    copyFileSync(file, join(staging, file));
  }
  if (existing) {
    const backups = join(root, "extensions-backups");
    mkdirSync(backups, { recursive: true });
    backup = join(backups, `find-files-${Date.now()}`);
    renameSync(target, backup);
  }
  try {
    renameSync(staging, target);
  } catch (error) {
    if (backup) renameSync(backup, target);
    throw error;
  }
} finally {
  rmSync(staging, { recursive: true, force: true });
}
console.log(`Installed Find Files in ${target}`);
if (backup) console.log(`Previous version saved in ${backup}`);
