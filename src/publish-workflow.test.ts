// Contract test for .github/workflows/publish.yml.
//
// The release path publishes through npm OIDC trusted publishing, scoped to
// the `npm` GitHub environment. This test pins the properties that make that
// safe, so a later edit cannot quietly reintroduce a stored token or widen
// who can mint the OIDC credential. It reads the workflow as TEXT: no YAML
// library is a direct dependency of this package, and the assertions are all
// about lines that must or must not appear in a given block.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";

const workflow = readFileSync(
  new URL("../.github/workflows/publish.yml", import.meta.url),
  "utf8",
);

/** Strip `#` comments so prose in comments cannot satisfy or fail a check. */
function code(text: string): string {
  return text
    .split("\n")
    .map((line) => line.replace(/(^|\s)#.*$/, ""))
    .join("\n");
}

/** The top-level block that starts at `key:` and ends at the next top-level key. */
function topLevelBlock(text: string, key: string): string {
  const lines = text.split("\n");
  const start = lines.findIndex((l) => l.startsWith(`${key}:`));
  if (start < 0) return "";
  const end = lines.findIndex((l, i) => i > start && /^[^\s#]/.test(l));
  return lines.slice(start, end < 0 ? undefined : end).join("\n");
}

/** Map of job id -> job body text (jobs are two-space-indented keys under `jobs:`). */
function jobs(text: string): Map<string, string> {
  const lines = topLevelBlock(text, "jobs").split("\n").slice(1);
  const result = new Map<string, string>();
  let current: string | null = null;
  let body: string[] = [];
  for (const line of lines) {
    const m = /^ {2}([A-Za-z0-9_-]+):\s*$/.exec(line);
    if (m) {
      if (current) result.set(current, body.join("\n"));
      current = m[1];
      body = [];
    } else if (current) {
      body.push(line);
    }
  }
  if (current) result.set(current, body.join("\n"));
  return result;
}

const src = code(workflow);
const jobMap = jobs(src);
const build = jobMap.get("build") ?? "";
const publish = jobMap.get("publish") ?? "";

describe("publish.yml contract", () => {
  it("references no stored secret", () => {
    expect(workflow).not.toContain("secrets.");
  });

  it("is triggered only by pushes of v* tags", () => {
    const on = topLevelBlock(src, "on");
    expect(on).toMatch(/^on:\s*$/m);
    expect(on).toMatch(/^ {2}push:\s*$/m);
    expect(on).toMatch(/^ {4}tags:\s*$/m);
    const tagPatterns = [...on.matchAll(/^ {6}- ['"]?([^'"\s]+)['"]?\s*$/gm)].map(
      (m) => m[1],
    );
    expect(tagPatterns).toEqual(["v*"]);
    for (const forbidden of [
      "branches",
      "branches-ignore",
      "tags-ignore",
      "pull_request",
      "pull_request_target",
      "workflow_dispatch",
      "workflow_call",
      "workflow_run",
      "schedule",
      "release",
    ]) {
      expect(on).not.toMatch(new RegExp(`^\\s*${forbidden}:`, "m"));
    }
  });

  it("grants no permissions at workflow level", () => {
    expect(src).toMatch(/^permissions:\s*\{\s*\}\s*$/m);
  });

  it("has exactly the build and publish jobs", () => {
    expect([...jobMap.keys()].sort()).toEqual(["build", "publish"]);
  });

  it("grants id-token: write only within job publish", () => {
    const occurrences = src.match(/id-token:\s*write/g) ?? [];
    expect(occurrences).toHaveLength(1);
    expect(publish).toMatch(/id-token:\s*write/);
    expect(build).not.toMatch(/id-token/);
    // A blanket grant would hand build an id-token without naming it.
    expect(src).not.toMatch(/write-all|read-all/);
    expect(build).toMatch(/^ {4}permissions:\n {6}contents: read\n {4}\S/m);
  });

  it("scopes job publish to the npm environment, after build", () => {
    expect(publish).toMatch(/^ {4}environment:\s*['"]?npm['"]?\s*$/m);
    expect(publish).toMatch(/^ {4}needs:\s*\[?\s*build\s*\]?\s*$/m);
  });

  it("runs only allowlisted steps in job publish", () => {
    // An allowlist, not a blocklist: any added command (npm install, npx,
    // git clone, ...) would run beside the OIDC credential.
    const uses = [...publish.matchAll(/uses:\s*([\w.-]+\/[\w.-]+)@/g)].map((m) => m[1]);
    expect(uses.sort()).toEqual(["actions/download-artifact", "actions/setup-node"]);
    const runs = [...publish.matchAll(/^\s*(?:-\s+)?run:\s*(.*)$/gm)].map((m) => m[1].trim());
    expect(runs).toEqual([
      "|",
      "npm publish ./*.tgz --access public --provenance --ignore-scripts",
    ]);
    // The one block-scalar run is the npm version check: npm and node only.
    const block = publish.slice(publish.indexOf("run: |"), publish.indexOf("- uses: actions/download-artifact"));
    for (const line of block.split("\n").slice(1).map((l) => l.trim()).filter(Boolean)) {
      expect(line).toMatch(/^(v=\$\(npm --version\)|if ! node -e .*|echo "::error::.*"|exit 1|fi)$/);
    }
  });

  it("interpolates no expression into the workflow", () => {
    // ${{ }} inside run: is an injection vector; this file needs none.
    expect(src).not.toMatch(/\$\{\{/);
  });

  it("carries the tag/version guard in job build", () => {
    expect(build).toContain("require('./package.json').version");
    expect(build).toContain("GITHUB_REF_NAME");
    const guard = build.slice(build.indexOf("Refuse a tag"), build.indexOf("- uses: actions/setup-node"));
    expect(guard.match(/^\s+exit 1\s*$/gm) ?? []).toHaveLength(2);
  });

  it("carries the master-ancestry guard in job build", () => {
    expect(build).toContain(
      "git fetch origin +refs/heads/master:refs/remotes/origin/master",
    );
    expect(build).toMatch(
      /git merge-base --is-ancestor "\$GITHUB_SHA" refs\/remotes\/origin\/master/,
    );
  });

  it("pins every action to a full commit sha", () => {
    const uses = [...src.matchAll(/uses:\s*(\S+)/g)].map((m) => m[1]);
    expect(uses.length).toBeGreaterThan(0);
    for (const ref of uses) {
      expect(ref).toMatch(/^[\w.-]+\/[\w.-]+@[0-9a-f]{40}$/);
    }
  });
});
