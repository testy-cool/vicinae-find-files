import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { command, search, searchFolders } from "./search.ts";

const signal = new AbortController().signal;

test("blank, short indexed and cancelled requests skip even the root check", async () => {
  for (const result of await Promise.all([
    search("/missing", "  ", true, signal),
    search("/missing", "ab", false, signal),
    search("/missing", "abc", true, AbortSignal.abort()),
  ])) assert.deepEqual(result, { hits: [], partial: false });
});

test("live search preserves literal terms and ranks basename before path", async t => {
  const root = mkdtempSync(join(tmpdir(), "find-files-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const files = [".hidden/Alpha Beta", "beta/alpha", "alpha/beta folder/other",
    "alpha/.git/beta", "alpha/node_modules/beta", "alpha/Backups/beta", "alpha/target/beta",
    "alpha/.cache/beta", "beta/none", "a[?]*\n--file"];
  for (const file of files) {
    mkdirSync(join(root, file, ".."), { recursive: true });
    writeFileSync(join(root, file), "");
  }
  symlinkSync(join(root, "alpha/target"), join(root, "alpha/link"));
  const result = await search(root, "  BETA  alpha ", true, signal);
  assert.deepEqual(result.hits.map(hit => hit.path.slice(root.length + 1)), [
    "beta/alpha", ".hidden/Alpha Beta", "alpha/beta folder", "alpha/beta folder/other",
  ]);
  assert.equal(result.hits[2].kind, "folder");
  const links = await search(root, "alpha/link", true, signal);
  assert.deepEqual(links.hits.map(({ path, kind }) => [path, kind]), [[join(root, "alpha/link"), "link"]]);
  await assert.rejects(search(join(root, "alpha/link"), "beta", true, signal), /unavailable/);
  assert.equal(result.partial, false);
  assert.equal((await search(root, "--file [?]*", true, signal)).hits[0].path, join(root, files.at(-1)!));
  assert.equal((await search(root, "nothing", true, signal)).hits.length, 0);
  for (let i = 0; i < 100; i++) writeFileSync(join(root, "many-" + i), "");
  const many = await search(root, "many-", true, signal);
  assert.equal(many.hits.length, 80);
  assert.equal(many.partial, true);
});

test("plocate interprets wildcard and option characters literally", t => {
  const root = mkdtempSync(join(tmpdir(), "find-files-"));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const match = root + "/--HELLO/a[*]?\\b";
  writeFileSync(root + "/paths", [match, root + "/--hello/a*b", root + "/a[*]?\\b", ""].join("\n"));
  execFileSync("/usr/sbin/plocate-build", ["-l", "no", "-p", root + "/paths", root + "/db"]);
  const { tool, args } = command(root, ["--hello", "[*]?\\b"], false);
  assert.equal(execFileSync(tool, ["-d", root + "/db", ...args]).toString(), match + "\0");
});

test("cancelling an active search discards pending output", async () => {
  const controller = new AbortController();
  const running = search(process.cwd(), "no-match", true, controller.signal);
  controller.abort();
  assert.deepEqual(await running, { hits: [], partial: true });
});

test("unavailable roots report an error", async () => {
  await assert.rejects(search("/missing", "word", false, signal), /unavailable/);
});

test("folder choices stay inside home and omit missing, ignored and linked directories", t => {
  const home = mkdtempSync(join(tmpdir(), "find-files-"));
  t.after(() => rmSync(home, { force: true, recursive: true }));
  for (const folder of ["Work", ".config", "Project files", "node_modules"]) {
    mkdirSync(join(home, folder));
  }
  symlinkSync(join(home, "Work"), join(home, "shortcut"));
  writeFileSync(join(home, "notes.txt"), "");
  assert.deepEqual(searchFolders(home, ""), ["Home"]);
  assert.deepEqual(searchFolders(home,
    " Work, .config, Project files, Work, ., .., /tmp, missing, shortcut, notes.txt, node_modules"),
    ["Home", "Work", ".config", "Project files"]);
});
