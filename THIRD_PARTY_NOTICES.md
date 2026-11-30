# Third-party source

This application contains adapted GPLv3 code from [terraforming-mars/terraforming-mars](https://github.com/terraforming-mars/terraforming-mars), pinned at `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e` (November 29, 2026). Original contributors retain their copyrights. The upstream license is preserved at `vendor/terraforming-mars/LICENSE` and this derivative application is distributed under GPLv3; see `LICENSE`.

The upstream package metadata's ISC label conflicts with its README and GPLv3 license file. This project uses the GPLv3 terms, preserves notices, and will provide the corresponding source for distributed application code. This note does not grant rights to separately owned board-game artwork or branding.

Only source and tests are vendored. No upstream raster images, fonts, sound, or original printed card scans are included. Our runtime uses an adapter and bundler replacements for Node persistence and non-enabled card manifests; original vendored source is kept unchanged so modifications are traceable.

The vendored `src/server` tree contains additional expansion hooks needed by shared engine code. Only the base, Corporate Era, and Prelude manifests are enabled. Tests for other expansions are retained as upstream source references and are not claimed as supported features.

Direct npm dependencies and their exact versions are recorded in `package-lock.json`. Preserve their package notices when bundling and publishing.
