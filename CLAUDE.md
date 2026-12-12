# RoseWarq

Offline, open-source (Apache-2.0) desktop writing app for books in Urdu (Nastaliq) and English.
Milestones are in `PLAN.md`; ticking its boxes is the only edit it gets.

## Priorities, in order
1. Small installer. 2. Low RAM/CPU. 3. Correct Urdu/Nastaliq rendering and bidi editing on
Windows, macOS, Linux. 4. Minimal code, no extra features.

## Rules
- Ask before adding any dependency; pin exact versions.
- TypeScript strict, explicit types, English comments. Tests: layers, helpers and rules in
  `docs/TESTING.md` (real files and SQLite, E2E on the built app; no tests of React internals).
- Security: contextIsolation, sandbox, no nodeIntegration, CSP; file access only via preload.
- No network or CDN: bundle everything. Only fonts with clear licenses.
- One milestone at a time. Before done: `npm run typecheck && npm run lint`, then
  `npm run build:linux && scripts/measure.sh` and report installer size and RAM.
- Renderer libraries go in `devDependencies` (Vite bundles them; `dependencies` get packaged twice).
- Urdu and English only; other languages are paused (no samples, fonts, normalization or config).
- Noto Nastaliq Urdu 4.000 is vendored (npm copy is 3.007). Later: it draws Sindhi ڳ ڱ as bare
  dots, so Sindhi must use a Naskh font.
- Git: one logical change per commit, tiny fixes included; never bundle a fix into a feature or
  unrelated changes together (a multi-part feature is several commits: IPC, UI, save logic, ...).
  Before each commit run `git status` and `git diff --staged --stat`; stage only that change's files.
  Commit only when typecheck, lint (no warnings) and `npm run format:check` pass.
  Subject "type: what changed" (feat, fix, refactor, test, chore, docs), imperative, max 72 chars,
  specific without opening the diff; a one-line body only when the reason is not obvious.
  A bug found mid-task: commit the current change, then fix it in its own commit.
  Never rewrite history, push, amend or force.
