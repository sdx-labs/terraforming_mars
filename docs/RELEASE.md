# Private Site release record

Version 1 was deployed successfully on November 30, 2026, at 12:31 p.m. EST.

**Live Site:** https://mars-private-table.deep-boar-8280.chatgpt.site

Access remains owner-only. No friend invitations or audience changes were made. The deployed implementation includes private tables for two through six people, solo modes, base game, Corporate Era, and Prelude. The sixth seat remains an explicit extended-table variant.

## Provenance

| Item | Verified value |
| --- | --- |
| Site | `appgprj_6b0d9e90cdfc819189d70e26ce2587ce` |
| User-facing version | `1` |
| Source commit | `91bb462887578fa1b1679034ae43cfd9f0d33460` |
| Saved version | `appgprj_6b0d9e90cdfc819189d70e26ce2587ce~appgver_71c38d3c58a481919bd1979c2f972737` |
| Deployment | `appgdep_6b0db2d729a88191ba548120cb2cd58f` |
| Deployment result | `succeeded` |
| Rules adapter | `2` |
| Pinned engine | `ba63d01e40ce2b328d182d1fb20b1f44d52b1d9e` |

The separate deployment checkout is `/workspace/terraforming-mars-sites-deploy`. Git remote `main` was read back and matched the source commit exactly. The artifact was built from that clean commit, and `get_site_version` independently confirmed the same SHA. The development repository's GitHub origin was preserved.

The final local archive is `/workspace/terraforming-mars-private-release.tar`, SHA-256 `2260668bdf242b0d995453f5d6c899d5a4d7dbeac0eeb65f5e5926a8cc2a9471`. It contains build output and hosting/migration metadata, not the source tree. The native saved-version response records its separately normalized stored archive with nine files; do not compare its content hash to the outer submitted tar as though they were the same byte stream.

## Accepted packaging procedure

The native validator rejected `server/index.js` at archive root; it accepts `dist/server/index.js`. It also rejects tar hard-link entries. Both initial errors occurred before any version was saved. The corrected archive produced version 1.

After committing and checking the exact source in the separate checkout, build it and package regular files:

```sh
npm run build
tar --hard-dereference -cf /workspace/terraforming-mars-private-release.tar -C dist .openai -C .. dist/server dist/.openai
```

This preserves root `.openai/hosting.json`, the supported Worker entrypoint, and generated migration metadata. Keep the archive unchanged until the native save succeeds. The official schema/build contract and pinned source links are in `SITES_BUILD_INTEGRATION.md`.

`scripts/sites-source-access.py` is the reviewed narrow replacement for the unavailable installed Git helper. Run it with `inspect`, `fetch`, or `push` in the intended checkout, using a terminal with hidden stdin. Wait for its ready prompt, then supply the native credential object as one newline-terminated JSON object through stdin. Never put a credential in command arguments, a file, output, a Git remote, or persistent config. Refresh an expired credential using the same Site ID. The helper pins the exact returned HTTPS remote, checks the Site manifest, rejects dirty pushes, uses non-force Git, and disables redirects and credential helpers.

After pushing, run its read-only `inspect` operation and verify remote `main` equals the built commit. Reconfirm owner-only access, then use `save_version_and_deploy_private` with that commit and archive. Preserve a returned saved-version/deployment ID and continue that operation rather than saving duplicates.

## Verified and unverified behavior

- The release originally passed 115 application tests. A later full run passes **121**, adding six solo final-greenery checks without changing production code. Coverage includes actual local Worker/D1 migrations, six distinct seats, private projections, concurrency, retries, restart, and long-game replay.
- The last selected inherited rules run passed **969 checks**. The known unsupported Turmoil test remains excluded from that selected gate and present in the all-contexts command.
- Native deployment succeeded and returned the live URL. Native `get_site_version` confirms source provenance.
- Native `read_database_overview` confirms hosted binding `DB` and both `rooms` and `replay_budgets`. The initial hosted schema therefore exists.
- Cloud Browser navigation failed with `ERR_TUNNEL_CONNECTION_FAILED`. Attempting to inspect the resulting browser error page was denied by its URL policy. No bypass, alternate network path, or authentication workaround was attempted. Opening the live URL in the Codex panel was initially queued. Subsequent native Worker logs now confirm the page and its authenticated initial APIs loaded in that browser, as detailed below; direct UI inspection is still unavailable.
- A fresh interactive sign-in flow, game commands and resume, six human sessions, phone/tablet interaction, hosted game-replay capacity, and backup/restore remain unverified. The site is a private validation release, not a fully accepted six-person release.

## Hosted initial-load evidence

A later read-only native inspection reconfirmed active version 1, the same live URL, owner-only custom access, and zero external viewers. The recent Worker error query returned only five missing `/favicon.ico` requests (404, normal Worker outcome); it showed no application exception. The favicon miss does not prevent page or API loading.

The surrounding native log query returned 69 events from 12:31:44 p.m. through 12:37:30 p.m. EST on November 30, 2026. For requests identified as `CodexBrowser`, `/`, the hashed JavaScript and CSS assets, `/api/me`, and `/api/catalog` returned 200. All 35 observed `/api/rooms` reads returned 200. The platform supplied the expected authenticated identity header on these requests; no identity values, headers, IP addresses, or raw logs are saved in project evidence. The remaining events were platform-renderer requests. Every event reported Worker outcome `ok`; no game-write request appeared in this bounded result.

The native database viewer independently returned zero rows from `DB.rooms`, with no additional rows. This establishes a working authenticated initial page/API load and live table-list reads. It does not establish table creation, a game decision, reload recovery, a fresh sign-in interaction, or another person's access. Empty-list latency is not a game replay capacity measurement.

A bounded comparison against the pinned official Sites auth addon found no concrete mismatch: the user ID/email headers, sign-in/out paths, and `return_to` handling agree; table invitations normalize email then bind to authenticated user ID. No authentication manifest field is missing. No code changes or repeated test run were needed for that review.

## Next acceptance steps

1. Open the live Site with the owner's ChatGPT account. Confirm the table list and controls load. Create a solo table, start, submit a legal setup choice, then reload and confirm the same seat and pending decision resume.
2. Obtain the five intended friends' email addresses and authorization to grant viewer access. Add only those people to Site sharing. Site access and the game's email invitations are separate layers; the same invited email must be used when each person signs in and claims their seat.
3. Create a six-seat table with those invitations. Verify six independent accounts see only their own offers, complete setup, play turns, disconnect/rejoin, and resume without duplicate actions. Check an uninvited account cannot access the table.
4. Complete phone/tablet, nested payment/placement, identity switching, concurrent-tab, and accessibility checks. Fix observed issues before calling the interface accepted.
5. Measure hosted replay limits and execute the isolated recovery drill in `OPERATIONS.md`. Keep independent card/edition reconciliation open within its documented limits.

The friend-email question and a request for an owner solo create/start/decision/reload check are pending. The deployment did not fabricate test identities or create production game records. The user subsequently resumed the goal. A normal connection check established that the Cloud proxy rejects the Site hostname, which is absent from the restricted environment allowlist. A narrow supported change request preserved package-manager grants and added only the Site hostname, but its confirmation did not complete and no settings changed. The user subsequently approved that exact hostname. A retry after approval returned the same confirmation failure; a fresh status read still shows no custom hosts. Approval is recorded and must not be requested again. Applying the approved setting through the Cloud environment settings is now pending. Automatic continuation is now paused after three consecutive checks found the approved setting still unapplied. The goal is not complete; authorization remains recorded and the deployed Site remains online and private. Friend recipients are a separate operational dependency.
