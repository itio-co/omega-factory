# Changelog

All notable changes to Omega Factory are documented in this file.

The format is based on [Keep a Changelog](https://keepachangelog.com/en/1.1.0/),
and this project uses [Semantic Versioning](https://semver.org/) (see [RELEASING.md](RELEASING.md)).

## [Unreleased]

### Added

- Release process: this changelog, `RELEASING.md`, and a release workflow that publishes a GitHub release from a `v*` tag.
- The app version, read from `package.json` at build time, shown at the bottom of the field guide (Guide).

## [0.1.0] - 2026-12-12

First versioned release.

### Added

- Playable demo: Things editor and simulation, 3D factory world and factory board, flows, quests, Logic Lab and Insight Journal, local saves, desktop (Electron) build, and CI checks ([#1](https://github.com/itio-co/omega-factory/pull/1)).
- Installable PWA, and kind `dev` deployment behind the shared ingress at `/omega-factory` ([#2](https://github.com/itio-co/omega-factory/pull/2)).
- Durable Wishes with a YAML-backed Wish server and an opt-in Kido worker, disabled by default ([#3](https://github.com/itio-co/omega-factory/pull/3)).
- Cross-factory transport M1: transport spec, link types and schema, save format v3 with migration from v1/v2 ([#4](https://github.com/itio-co/omega-factory/pull/4)).
- Cross-factory transport M2 and M3: transport simulation, World-map link tool, link rendering and inspector, link-aware bottleneck diagnosis ([#5](https://github.com/itio-co/omega-factory/pull/5)).
- Installed PWA opens maximized on desktop ([#6](https://github.com/itio-co/omega-factory/pull/6)).
- Wish server container image and `WISH_REMOTE`; `WISH_ENABLED` defaults off ([#7](https://github.com/itio-co/omega-factory/pull/7)).
- Wish UI behind the runtime feature flag `features.wishes`, default off ([#8](https://github.com/itio-co/omega-factory/pull/8)).
- Maximize-on-launch behind `features.maximizeOnLaunch`, default off, at most once per launch ([#10](https://github.com/itio-co/omega-factory/pull/10)).

### Fixed

- Local deploy verify sends the ingress Host header, so it no longer gets a 404 ([#9](https://github.com/itio-co/omega-factory/pull/9)).

[Unreleased]: https://github.com/itio-co/omega-factory/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/itio-co/omega-factory/releases/tag/v0.1.0
