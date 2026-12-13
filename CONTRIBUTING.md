# Contributing

Thanks for your interest in contributing to qontinui. This document explains how to submit changes and what you're agreeing to when you do.

**Outside pull requests are not accepted at present.** Every change to this repository comes from a branch of this repository, pushed by the maintainer or the maintainer's automation, and a pull request from a fork will not be merged. The terms and steps below are the ones that apply if outside contributions open.

## License: AGPL-3.0-or-later

This project is licensed under the **GNU Affero General Public License v3 or later** (`AGPL-3.0-or-later`). The full text is in [`LICENSE`](LICENSE).

What this means for you as a contributor:

- Anyone can use, modify, and redistribute the code under the same AGPL terms.
- If you (or anyone else) runs a modified version of qontinui as a network service, the AGPL requires you to publish your modifications under AGPL too — this is the "network copyleft" provision and the reason this project chose AGPL.
- For typical self-hosting, internal use, forking, or contributing back, AGPL is no different from GPL in practice.

If your employer has policies about contributing to AGPL projects, please confirm with them before you submit a PR.

## Developer Certificate of Origin (DCO)

Contributions are accepted under the **Developer Certificate of Origin (DCO) 1.1** — *not* a CLA. The DCO text is kept in [`DCO.txt`](DCO.txt) for reference. Certify that you wrote (or otherwise have the right to submit) your contribution by adding a `Signed-off-by` trailer to every commit:

    git commit -s -m "your message"

This appends `Signed-off-by: Your Name <your@email>` from your `git config user.name` / `user.email`. No bot or CI check verifies the trailer. Your contributions are licensed inbound under the same `AGPL-3.0-or-later` as the project (inbound = outbound); you retain copyright in your contributions. No relicensing rights are granted — the apps/libraries in this repository keep no dual-/commercial-license lever (the embeddable `ui-bridge` library, which used to keep one through a CLA, is now MIT-licensed and takes contributions under the DCO as well).

Trivial changes (typo fixes, single-line documentation tweaks) still benefit from a sign-off but the maintainer may waive it at their discretion.


## Code style

This repository follows these conventions:

- Edit existing files in preference to creating new ones; keep changes scoped to the task.
- No comments unless the *why* is non-obvious. Don't narrate what well-named code already says.
- No backwards-compatibility shims unless explicitly requested.
- Type-check with `npm run typecheck` (`tsc --noEmit`, `strict` in `tsconfig.json`), lint with `npm run lint` (ESLint over `src/`, configured in `eslint.config.js`), test with `npm test` (Vitest, using its default test-file discovery; the tests live in `src/` as `*.test.ts`), and build with `npm run build` (tsup). No formatter is configured (there is no Prettier config or dependency). The README's Development section lists the same commands.
- Every pull request runs two workflows: `.github/workflows/ci.yml` (`CI`) runs typecheck, lint, test and build, and `.github/workflows/qontinui-ci.yml` (`qontinui CI`) runs `tsc --noEmit`, lint, build and test. `npm run lint` passes no `--max-warnings`, so ESLint warnings do not fail it; errors do. `pre-commit run --all-files` runs generic YAML/JSON/large-file/merge-conflict checks and a `dist/index.d.ts` freshness check, but none of the four checks above.

## Submitting a change

1. Fork the repository and create a feature branch.
2. Make your change. Add tests where appropriate.
3. Run the local checks (type-check, lint, tests, build) — the Code style section above names the commands.
4. Open a pull request against `master`. Describe the *why* in the PR body, not the *what* — the diff already shows the *what*.
5. Ensure every commit carries a `Signed-off-by` trailer (`git commit -s`).
6. A maintainer will review. Expect feedback; we keep the bar high because every change becomes part of the shipped product.

## Reporting bugs / requesting features

Open a GitHub issue. For security vulnerabilities, please email the maintainers directly rather than filing a public issue.

## Code of conduct

Be kind. Be specific. No harassment. Discussions stay on the technical merits.
