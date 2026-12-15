# Drilling Maestro documentation

[Project overview](../README.md) · [Русская версия README](../README.ru.md) · **0.4.0-beta.2**

This directory contains the simulator's gameplay guide, engineering references, build instructions and reproducible development checks.

## Current documentation

| Document | Purpose |
| --- | --- |
| [Gameplay guide](GAMEPLAY.md) | How to start, what the player controls, how assignments and evaluation work. |
| [Game Design Case Study](DESIGN_CASE_STUDY.md) ([RU](DESIGN_CASE_STUDY.ru.md)) | Design reasoning, alternatives and validation for five decisions. |
| [Screenshot gallery](screenshots/README.md) | Actual pre-release interface, gameplay, guidance and report. |
| [Windows build guide](WINDOWS_DESKTOP_GUIDE.md) (RU) | Build, launch, update and save locations. |
| [Help and localization](HELP_AND_LOCALIZATION.md) | Onboarding, help design and EN/RU catalog. |
| [Drill-string resistance model](RESISTANCE_MODEL.md) (RU) | Engineering approximation, in-game assumptions and source references. |
| [Terminology](TERMINOLOGY.md) (RU/EN) | Approved terminology used in the UI and reference materials. |
| [Changelog](CHANGELOG.md) (RU) | Version history. |

## Validation

Validation of the working `0.4.0-beta.2` source on 15 December 2026:

| Check | Result |
| --- | --- |
| `npm run lint` | Passed |
| `npm test` | 195 passed, 0 failed |
| `npm run build` | Passed; web and PWA bundle generated |
| `npm run test:localization` | Passed; EN interface, localization persistence, help, six fields, assignment, console, guided demo, report, preserved saves, desktop sizes |
| `npm run test:menu` | Passed; RU menu, fresh/active trial isolation, save/restore, cancelled replacement, rejected writes, fixed readout slots |
| `npm run dist:win` | Passed; Windows x64 package, matching embedded and external game bundles, ZIP integrity verified |

The browser suites used fresh isolated profiles and local production files at 1366×768 and 1920×1080. Both passed in the project's isolated local browser test mode.

To reproduce:

```bash
npm ci
npm run lint
npm test
npm run build
npm run test:menu
npm run test:localization
```

Browser smoke tests require Chrome or Edge; they run against `dist/` using an isolated profile. Full scenario playthrough utilities under `tests/playthroughs/` are separate from `npm test`; older results are historical snapshots, not a fresh release-wide test.

### Known limitations

- External player sessions have not been conducted; the checks above establish technical correctness, not usability for a new audience.
- The console is designed primarily for desktop-sized landscape screens; smaller mobile layouts have not been comprehensively validated.
- The Windows x64 build is unsigned and includes Electron. All files must be extracted together. Launching the freshly extracted executable in the restricted development environment was blocked by its Windows AppContainer directory permissions; a normal Windows launch on another machine has not yet been verified. Browser and desktop saves are separate and local to their respective profiles.

## Engineering scope

The simulation uses engineering approximations and gameplay-calibrated parameters informed by publicly available geological and technical sources. It is designed to model drilling decisions interactively, rather than to calculate or operate a real well.

## Development history

See the [changelog](CHANGELOG.md) for changes by version. The six field scenarios are fictionalized regional models informed by geological and engineering data.
