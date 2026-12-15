# Contributing to RoseWarq

Thank you for helping. RoseWarq is a small, offline writing app for books in Urdu (Nastaliq) and
English, kept by one developer. These notes keep changes easy to review.

## Before you start

- **Bugs:** open an [issue](https://github.com/ahmxad/RoseWarq/issues) with your RoseWarq
  version, your operating system and the steps that show the problem.
- **Features:** open an issue first and wait for a reply before writing code. RoseWarq stays small
  on purpose, and a pull request for a feature nobody discussed may be closed.
- **Security problems:** do not open an issue. Follow [SECURITY.md](SECURITY.md).

What matters most, in order:

1. A small installer.
2. Low memory and CPU use.
3. Correct Urdu (Nastaliq) rendering and right-to-left editing on Windows, macOS and Linux.
4. As little code as possible, and no extra features.

Only Urdu and English are supported for now. Please don't add other languages, fonts or samples.

## Set up

You need Node.js 22 and npm.

```sh
git clone https://github.com/ahmxad/RoseWarq.git
cd RoseWarq
npm ci
npm run dev
```

## Make a change

- TypeScript in strict mode, with explicit types and comments in English.
- No network access and no CDN: everything the app uses is bundled. Fonts need a clear license.
- Keep Electron's security settings as they are: context isolation, the sandbox, no Node
  integration in pages, the Content Security Policy. Files are reached only through the preload.
- **Dependencies:** ask in an issue before adding one. Pin exact versions. Libraries used only in
  the window (renderer) go in `devDependencies`.
- **Tests:** follow [docs/TESTING.md](docs/TESTING.md). Test what happens, using real files and
  SQLite, not React internals. A bug fix comes with a test that fails before the fix.

## Check your work

```sh
npm run verify             # format check, typecheck, lint (no warnings) and the tests
npm run test:e2e:headless  # end-to-end tests on the built app (Linux, needs Xvfb)
npm run test:e2e           # the same with visible windows (any OS)
```

If you change the build or add a dependency, also run `npm run build:linux` and
`scripts/measure.sh`, and put the installer size and memory use in your pull request.

## Commits and pull requests

- One logical change per commit. Don't mix a fix into a feature or unrelated changes together.
- Subject line: `type: what changed`, where the type is `feat`, `fix`, `refactor`, `test`,
  `chore` or `docs`. Use the imperative ("add", not "added") and keep it under 72 characters.
- Every commit must pass typecheck, lint and `npm run format:check`.
- Open the pull request against `main`. Say what changed and why, and how you checked it. CI
  runs on Linux, Windows and macOS and must pass.

## License

RoseWarq is under the [Apache License 2.0](LICENSE). By contributing, you agree that your work is
released under the same license.
