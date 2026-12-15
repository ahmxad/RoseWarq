# Security Policy

## Supported Versions

RoseWarq is maintained by a single developer. Only the latest release
receives security fixes.

| Version                  | Supported          |
| ------------------------ | ------------------ |
| Latest release           | :white_check_mark: |
| Older releases           | :x:                |

## Reporting a Vulnerability

Please do not open a public issue for a security problem.

Report it privately through GitHub:
**Security tab → Report a vulnerability**
(https://github.com/ahmxad/RoseWarq/security/advisories/new).

Please include:

- The RoseWarq version and your operating system.
- Steps to reproduce, or a sample book folder or file that triggers the problem.
- What you expected to happen and what happened instead.

### What to expect

- **Acknowledgement:** within 7 days.
- **Updates:** at least every 14 days until the report is resolved.
- **If accepted:** the fix is prepared privately and released as a new
  version. The advisory is published after the fix is available, and you are
  credited if you wish.
- **If declined:** you will get a short explanation of why it is not
  considered a vulnerability.

## Scope

RoseWarq is an offline desktop app. It has no server and sends no data over
the network. Examples of in-scope issues:

- Reading or writing files outside the open book folder (path escape).
- Code execution through a crafted book, chapter, import file or settings file.
- Bypassing the renderer sandbox, the Content Security Policy or the
  disabled Electron fuses.
- Problems in the build or release workflow (`.github/workflows`).

Out of scope:

- Issues that need an attacker who already has full access to your account
  or to your book folder.
- Vulnerabilities in Electron or Chromium themselves. Please report those
  upstream; we will update Electron to a fixed version.
- Installers being unsigned. This is a known limitation: Windows and macOS
  builds are not code-signed or notarized.

## Verifying downloads

Download installers only from the GitHub Releases page of this repository.

Each file on a release page shows its SHA-256 checksum. To check a download, compare that value
with the one your computer computes:

- Linux: `sha256sum rosewarq-<version>.AppImage`
- macOS: `shasum -a 256 rosewarq-<version>-arm64.dmg`
- Windows (PowerShell): `Get-FileHash rosewarq-<version>-setup.exe`

If they differ, do not install the file, and report it as described above.
