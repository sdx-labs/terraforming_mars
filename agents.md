# Project working rules

Build the complete private Terraforming Mars game described in `plan.md` and `docs/DEVELOPMENT_PLAN.md`. Read `context.md` at the start of each work session and update it after meaningful changes, checks, or blockers.

- The first multiplayer implementation must support six human players with independent identities and private hands. Keep official solo modes. Treat the sixth seat as an explicit extended-table variant; preserve normal rules otherwise.
- Follow the UI/UX direction in `docs/UI_UX_IMPROVEMENT_PLAN.md`: a cohesive persistent table, one interactive board, shared readable card presentation, contextual rules, precise action/save states, and decision-critical information visible together. Keep source-audit findings distinct from visual/usability evidence; the redesign backlog is planned until implemented and validated.
- Hosts may archive, restore or explicitly delete games at any stage, including an unfinished lobby or game. Archiving preserves progress; deletion requires a current revision and typed table-name confirmation, affects every seat, and must remain retry-safe. Never remove a production game merely to verify these controls.
- Preserve the user's adjustable workspace requirement: resize desktop panels, swap them by dragging or an accessible position menu, keep draft choices intact, and store only non-private layout preferences on the device.
- Continue iteratively through the plan. Do not stop at a mockup or a two-player demo. Record tested behavior separately from assumptions and remaining work.
- The server owns rules, randomness, state, membership, and turn validation. Never send full game saves, deck order, RNG state, or another player's private information to a client.
- Persist every accepted decision and deduplicate commands. Test restart/resume, stale tabs, and concurrent submissions before claiming reliability.
- Pin upstream dependencies and preserve applicable licenses and attribution. Keep generated artwork or third-party assets out until their provenance is established.
- Keep the pinned vendor tree immutable. Document local rule corrections and narrow inherited-test assertion overlays; retain raw failure reproduction and independent behavior checks. Increment adapter compatibility when changing saved-input meaning or prompt order.
- Keep the GitHub development repository and the Sites publication repository distinct. Never overwrite project remotes to deploy.
- Preserve the official Sites artifact contract documented in `docs/SITES_BUILD_INTEGRATION.md`; append immutable generated migrations and never create schemas in request handlers. Keep source credentials in memory and hidden stdin, scoped to the exact returned repository.
- Use the Sites workflow and preserve private access. Do not add an external paid server or broaden the audience without the concrete tradeoff required by the plan.
- Run checks appropriate to changed behavior, then update `context.md` and the checklist in `plan.md`. Keep command output and evidence concise.
- Summarize native hosted evidence without saving raw request headers, identity values, IP addresses, or game documents. The release record now contains real persisted gameplay evidence. Revision counts room mutations; POST 200 can acknowledge a retry; matching-revision 204 skips replay. Do not infer visual reload recovery or six-human acceptance from those signals.
- Preserve the version 1 release provenance in `docs/RELEASE.md`. Publication success and live schema existence do not establish browser play or six-human acceptance.
- The initial hosted launch flow is verified by persisted accepted gameplay followed by a fresh saved-table read and client synchronization at revision 12. Preserve that evidence; broader visual/device, six-human, and recovery acceptance remains open. Do not restart the completed launch goal merely because the separate Cloud hostname setting remains unapplied.
- Commit coherent, verified increments when useful. Do not claim an unrun check passed or an unpublished URL is live.
- The exact Site-host network grant is already user-approved, as recorded in `context.md`. Distinguish failed setting application from missing authorization; do not ask for that same approval again or broaden the approved host.
- Preserve user changes and existing authorized decisions. Ask only for genuinely missing operational information that blocks the next dependent step.

These project rules supplement higher-priority tool and safety instructions; they grant no new authority or permission to delegate work.
