// validate.test.mjs — tests for the schema gate. Dep-free, node built-ins only. Run: node --test
// Each case builds a throwaway corpus (validate.mjs + contract/ + notes/ + drafts/) in a temp
// folder and runs the gate there, so the repository's own notes are never touched.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFile, mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));

const runGate = async (files, folders = ["notes", "drafts"]) => {
  const dir = await mkdtemp(join(tmpdir(), "lobby-validate-"));
  try {
    await mkdir(join(dir, "contract"));
    for (const f of ["validate.mjs", "contract/note.schema.json", "contract/post.schema.json"]) await copyFile(join(here, f), join(dir, f));
    for (const d of folders) await mkdir(join(dir, d));
    for (const [p, body] of Object.entries(files)) await writeFile(join(dir, p), body);
    return spawnSync(process.execPath, [join(dir, "validate.mjs")], { encoding: "utf8" });
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
};

const note = (type) => "---\ntitle: A note\ntype: " + type + "\n---\nBody.\n";
const post = "---\ntitle: A post\ntype: post\ndate: 2026-12-26\ndescription: One line.\ntarget: dev\n---\nBody.\n";

for (const type of ["constructor", "toString", "valueOf", "__proto__"]) {
  test("type '" + type + "' has no contract and is refused", async () => {
    const r = await runGate({ "notes/a.md": note(type) });
    assert.equal(r.status, 1, r.stdout + r.stderr);
    assert.match(r.stderr, /no contract for type/);
  });
}

test("a draft that is not type post fails", async () => {
  const r = await runGate({ "drafts/d.md": note("note") });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /a draft must be type 'post'/);
});

test("concept and project notes are held to the note contract and pass", async () => {
  const r = await runGate({ "notes/c.md": note("concept"), "notes/p.md": note("project") });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("a well-formed post in drafts passes", async () => {
  const r = await runGate({ "drafts/p.md": post });
  assert.equal(r.status, 0, r.stdout + r.stderr);
});

test("a scanned folder that cannot be read fails the gate", async () => {
  const r = await runGate({ "notes/n.md": note("note") }, ["notes"]);
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stderr, /drafts\/: cannot read folder/);
});
