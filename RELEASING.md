# Releasing Omega Factory

Omega Factory uses [Semantic Versioning](https://semver.org/). Versions are written as `X.Y.Z` in `package.json`, and releases are tagged `vX.Y.Z` on `main`.

## Version numbers while on 0.x

- **Minor (`0.Y.0`)** for features: anything new a player, operator or developer can use.
- **Patch (`0.Y.Z`)** for fixes, docs and chores only.
- **Features behind a flag count.** A feature that ships default-off (for example `features.wishes` or `factory3d`) is still a feature, so it bumps the minor version.
- `0.x` means the public shape can still change. Breaking changes also bump the minor version while the major version is 0.

Current version: **0.1.0** ([release v0.1.0](https://github.com/itio-co/omega-factory/releases/tag/v0.1.0)).

Planned: the factory3d stack ([#13](https://github.com/itio-co/omega-factory/pull/13), [#14](https://github.com/itio-co/omega-factory/pull/14), [#15](https://github.com/itio-co/omega-factory/pull/15) and later PRs in that stack) is planned as **0.2.0**.

## During development

Add a line for each user-visible change under `## [Unreleased]` in [CHANGELOG.md](CHANGELOG.md), in the right group (`Added`, `Changed`, `Deprecated`, `Removed`, `Fixed`, `Security`), with a link to its PR.

## Making a release

1. **Release PR.** Open a PR that:
   - bumps `"version"` in `package.json` (and `package-lock.json`, via `npm version X.Y.Z --no-git-tag-version`);
   - renames `## [Unreleased]` in `CHANGELOG.md` to `## [X.Y.Z] - YYYY-MM-DD`, adds a fresh empty `## [Unreleased]` above it, and updates the compare links at the bottom.
2. **Merge.** The owner reviews and merges the release PR into `main`.
3. **Tag.** After the merge, the owner tags the merge commit on `main` with an annotated tag and pushes only the tag:

   ```sh
   git fetch origin
   git tag -a vX.Y.Z <main-commit> -m "Omega Factory X.Y.Z"
   git push origin refs/tags/vX.Y.Z
   ```

4. **GitHub release.** Pushing the tag runs [`.github/workflows/release.yml`](.github/workflows/release.yml). It checks that the tag matches `package.json`, runs `svelte-check`, the tests and the build, takes the `## [X.Y.Z]` section of `CHANGELOG.md` as the release notes, and creates the GitHub release `vX.Y.Z`. It does not deploy anything.

The app shows its version from `package.json` at the bottom of the field guide (Guide). It is injected at build time by Vite `define` (`__APP_VERSION__`).
