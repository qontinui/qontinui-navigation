// Contract test for .github/workflows/publish.yml.
//
// The release path publishes through npm OIDC trusted publishing, scoped to
// the `npm` GitHub environment. This test pins the properties that make that
// safe, so a later edit cannot quietly reintroduce a stored token or widen
// who can mint the OIDC credential. It reads the workflow as TEXT (no YAML
// library is a direct dependency of this package). Job publish, which holds
// the credential, is compared line for line against a literal, so ANY added
// key (shell:, env:, a with: input, continue-on-error, ...) fails the test.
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
    const m = /^ {2}['"]?([A-Za-z0-9_-]+)['"]?:\s*$/.exec(line);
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

  it("has only the expected top-level keys", () => {
    // A top-level defaults: or env: would reach the credentialed job too.
    const keys = [...src.matchAll(/^([^\s#][^:]*):/gm)].map((m) => m[1]);
    expect(keys).toEqual(["name", "on", "permissions", "jobs"]);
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

  it("runs exactly the pinned job publish, with no added key", () => {
    // An exact match, not a scan: any added command, shell:, env:, with:
    // input or continue-on-error would run or change things beside the OIDC
    // credential. Comments and blank lines are ignored; everything else is
    // pinned. Changing job publish means changing this literal, on purpose.
    const actual = publish
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== "");
    expect(actual).toEqual([
      "    needs: build",
      "    runs-on: ubuntu-latest",
      "    environment: npm",
      "    permissions:",
      "      contents: read",
      "      id-token: write",
      "    steps:",
      "      - uses: actions/setup-node@8fccf151e3ba8038c300f83b40c8fd1e94f9c5ce",
      "        with:",
      "          node-version: '24'",
      "          package-manager-cache: false",
      "      - name: Refuse an npm too old for trusted publishing",
      "        run: |",
      "          v=$(npm --version)",
      "          if ! node -e 'const [a,b,c]=process.argv[1].split(\".\").map(Number);process.exit(a>11||(a===11&&(b>5||(b===5&&c>=1)))?0:1)' \"$v\"; then",
      '            echo "::error::npm $v is older than 11.5.1, which trusted publishing needs"',
      "            exit 1",
      "          fi",
      "      - uses: actions/download-artifact@9000827ccba6bdab643e8b6fd33ac0654aef8333",
      "        with:",
      "          name: npm-package",
      "          path: .",
      "      - name: Publish",
      "        run: npm publish ./*.tgz --access public --provenance --ignore-scripts",
    ]);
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
    // The whole guard step, line for line: an inverted test, an early
    // `exit 0`, a reassigned variable or a working-directory all fail.
    const lines = guard
      .split("\n")
      .map((l) => l.trimEnd())
      .filter((l) => l.trim() !== "");
    expect(lines).toEqual([
      "Refuse a tag that is not this version or not on master",
      "        run: |",
      `          expected="v$(node -p "require('./package.json').version")"`,
      '          if [ "$GITHUB_REF_NAME" != "$expected" ]; then',
      '            echo "::error::tag $GITHUB_REF_NAME does not match package.json version ($expected)"',
      "            exit 1",
      "          fi",
      "          git fetch origin +refs/heads/master:refs/remotes/origin/master",
      '          if ! git merge-base --is-ancestor "$GITHUB_SHA" refs/remotes/origin/master; then',
      '            echo "::error::tag commit $GITHUB_SHA is not an ancestor of origin/master"',
      "            exit 1",
      "          fi",
    ]);
  });

  it("lets no step in job build bypass or reshape a check", () => {
    // continue-on-error or if: would make the guard advisory; shell:, env:,
    // defaults:, container: or services: change what the steps run.
    expect(build).not.toMatch(
      /^\s*(?:-\s+)?['"]?(continue-on-error|if|shell|env|defaults|container|services|working-directory)['"]?\s*:/m,
    );
  });

  it("keeps the checkout credential-free and the artifact mandatory", () => {
    expect(build).toMatch(/^ {10}persist-credentials: false$/m);
    expect(build).toMatch(/^ {10}if-no-files-found: error$/m);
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
