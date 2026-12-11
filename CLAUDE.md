# RoseWarq

Offline, open-source (Apache-2.0) desktop writing app for books in Urdu (Nastaliq) and English.
Milestones are in `PLAN.md`; ticking its boxes is the only edit it gets.

## Priorities, in order
1. Small installer. 2. Low RAM/CPU. 3. Correct Urdu/Nastaliq rendering and bidi editing on
Windows, macOS, Linux. 4. Minimal code, no extra features.

## Rules
- Ask before adding any dependency; pin exact versions.
- TypeScript strict, explicit types, English comments. Tests only for pure logic.
- Security: contextIsolation, sandbox, no nodeIntegration, CSP; file access only via preload.
- No network or CDN: bundle everything. Only fonts with clear licenses.
- One milestone at a time. Before done: `npm run typecheck && npm run lint`, then
  `npm run build:linux && scripts/measure.sh` and report installer size and RAM.
- Renderer libraries go in `devDependencies` (Vite bundles them; `dependencies` get packaged twice).
- Urdu and English only; other languages are paused (no samples, fonts, normalization or config).
- Noto Nastaliq Urdu 4.000 is vendored (npm copy is 3.007). Later: it draws Sindhi ڳ ڱ as bare
  dots, so Sindhi must use a Naskh font.
- Git: small "type: summary" commits per logical change, only when typecheck and lint pass; never push, amend or force.
