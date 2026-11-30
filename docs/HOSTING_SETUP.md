# Sites setup evidence

Updated November 30, 2026. Reuse private Site `appgprj_6b0d9e90cdfc819189d70e26ce2587ce` from `.openai/hosting.json`.

## Current launch status

The prior D1/build-contract blocker is resolved. The official public [`openai/sites`](https://github.com/openai/sites) repository and its published initializer/build plugin establish `"d1": "DB"` plus copying generated `drizzle/**` into `dist/.openai/drizzle/**`. The existing Worker build now implements that contract, with generated schema-only migrations for both tables and passing actual-D1 migration/restart/retry checks. See [the pinned source and integration evidence](SITES_BUILD_INTEGRATION.md).

The supplied Git workflow helper is still absent. A credential-free request to the exact returned Site Git endpoint established a Basic authentication challenge. `scripts/sites-source-access.py`, a narrow replacement for the absent installed helper, accepted the issued credential through hidden stdin, scoped its in-memory Git authorization header to that exact URL, disabled credential persistence/redirects, and successfully ran read-only `git ls-remote --heads`. It returned no branches, establishing authenticated access to the empty Site source repository. No credential was written to disk, printed, or included in a command argument. The owner-private audience is unchanged. Source commit `91bb462887578fa1b1679034ae43cfd9f0d33460` was then uploaded, read back, packaged, and successfully deployed as version 1. Native inspection confirms the exact source and live `DB` binding with both tables. See [the release record](RELEASE.md) for the live URL, accepted archive layout, and deployment identifiers.

The sections below preserve the earlier investigation. Statements there about an unknown D1 value or unverified source authentication describe that earlier state, not current blockers. The managed preview relay failure is still an outstanding verification limit. A later live-Site browser attempt failed with `ERR_TUNNEL_CONNECTION_FAILED`, followed by a URL-policy denial when inspecting the resulting error page. Browser sign-in/play is unverified.

## Available supported contract

The Sites skill defines server-backed output as an ES module at `dist/server/index.js` with a default export containing `fetch`. Its source `.openai/hosting.json` must retain `project_id` and omit `static`. The supplied Worker starter build copies the manifest into `dist/.openai/hosting.json`; its artifact validator imports the emitted JavaScript through a data URL and asserts `typeof module.default.fetch === 'function'`.

The current game emits the required Worker entrypoint and its artifact build copies the source manifest to `dist/.openai/hosting.json`. This establishes only the minimum Worker layout, not hosted D1 readiness or proof of publication.

The documented publication workflow pushes the exact source state through the Sites source helper, uses its returned commit SHA and archive, then calls the appropriate native save/deploy tool. The archive is build output, not the whole source checkout. Keep the GitHub repository and Sites source checkout separate. Credentials belong in session memory and stdin only.

## D1 requirements that are documented

- The logical database binding belongs under `d1` in `.openai/hosting.json`; the standard binding name is `DB`.
- Sites provisions and connects the hosted database.
- The starter uses `db/schema.ts` and `npm run db:generate` (`drizzle-kit generate`). Generated SQL and Drizzle metadata must be inspected and committed.
- Migrations are schema-only and bounded. No request-time DDL. Applied SQL and Drizzle history are immutable.
- Sites applies hosted migrations before the Worker upload. Local preview data and hosted data are separate.
- The documented local migration command uses `drizzle/0000_example.sql`, generated `dist/server/wrangler.json`, binding `DB`, and persistence directory `.wrangler/state`.

The available references do **not** specify the exact non-null `d1` JSON value format or the hosting build plugin's migration metadata layout. The accessible starter manifest has `"d1": null`; the references do not establish whether an enabled declaration is a string or an object. Do not guess a binding structure or claim the local test schema is a hosted migration package. The missing starter/Vite integration is needed to generate and verify that configuration, or an authoritative equivalent must be obtained.

## Starter and helper availability

The executor-backed skill catalog is empty. A search across readable filesystem paths found no `project-setup.mjs`, `site-workflow.mjs`, `build-site.mjs`, `sites-env.mjs`, or supplied Vinext starter directory. This confirms the previous environment observation; it is not a repository defect.

Cloud skill reads succeed for the Sites main skill and references, the Vinext starter README/package/empty hosting manifest, and these individual supplied scripts:

- `scripts/run-framework.mjs`
- `scripts/sites-env.mjs`
- `scripts/tool-environment.mjs`
- `scripts/execution-profile.mjs`
- `scripts/install-ci.mjs`
- `scripts/build-verified.sh`
- Worker starter `scripts/build.sh` and `scripts/validate-artifact.mjs`

Cloud reads fail for explicitly documented executable Vinext files including `vite.config.ts`, `worker/index.ts`, `app/chatgpt-auth.ts`, and `drizzle.config.ts`, and for the source/setup helpers. The recovered scripts reference additional starter files and the missing Vite/Sites integration. Copying only them would produce an incomplete starter, so this investigation did not install that partial scaffold into the application.

The available package fixes the starter's framework versions at `vinext 1.0.0-beta.5`, `vite 8.0.13`, `next 16.3.4`, `react/react-dom 19.2.6`, `drizzle-orm 0.45.2`, and `drizzle-kit 0.31.10`. These are reference evidence, not installed project dependencies.

## Preview findings

`SITES_MANAGED_LINUX_CONTAINER=1`. `/usr/local/bin/sites-preview` is an installed compiled CLI, not the missing source/helper package. Its supported interface is `start SITE_ROOT`, `status`, or `stop`. `sites-preview status` returned `Sites preview stopped`.

The managed preview reference says to use that CLI only when browser QA is needed and the cloud browser tool is available. It invokes a nonempty package `scripts.dev` with the managed Vite host/port arguments, otherwise serves the declared static directory. No standalone replacement server, alternate browser-control infrastructure, or network-policy change was introduced. The CLI contains no recoverable Vinext starter or Sites build plugin source.

On the later browser-availability check, `cua.getState()` successfully initialized the browser workspace after an initial kernel reset. This provided concrete recovery evidence for one more managed preview attempt. `sites-preview start /workspace/terraforming_mars` still exited with `relay could not open browser port 4173: timed out waiting for relay readiness`; status returned stopped. No page was opened and no visual/device checks were performed. Browser initialization alone did not repair the preview relay.

## Next action

Continue the framework-independent engine, service, and React UI work. Before publication, recover the complete supplied Sites/Vinext integration or obtain an authoritative supported equivalent; then generate D1 migrations, build the full artifact, open the existing Sites source repository through its workflow, package exact committed source, and deploy privately. The unavailable helper has not prevented meaningful engine/UI progress, so it alone does not justify stopping the overarching goal.

## Recheck after environment resume at `ffc47c9`

The resumed environment is running and connected, with current configuration observations. Its executor skill catalog is still empty, and a bounded filesystem search found none of the missing Sites helpers or complete Vinext starter. Current tool discovery exposes the Sites native registration/source-credential/publication/database-read operations, but no helper-download or hosting-schema inspection operation.

The storage reference is unchanged. One representative previously missing resource, `vite.config.ts`, was checked after resume and still could not be read. The other failed resources were not retried. A bounded official-documentation search found [OpenAI's Sparkboard showcase](https://developers.openai.com/showcase/idea-intake), which independently confirms logical DB binding, Drizzle schema/migrations, and inclusion of Worker/hosting/migration output in the artifact. That page provides neither an exact enabled `d1` JSON example nor downloadable integration source, so it does not close the packaging gap.

The environment reports desktop capability as on-demand/unknown and only an SSH portal. This is not evidence that the failed preview relay recovered. No preview retry, credential request, publication, Site creation, or environment/network change was attempted in this recheck. The helper/D1 integration gap is unchanged; this is a verification of the existing limitation, not new implementation progress.

## Source-access fallback review after `d9cff93`

Native `get_site` reconfirmed owner-only custom access, version 0, and no live URL. A short-lived source credential was refreshed to evaluate the previously untried source-repository inspection route. It remains in tool-session memory only; no token was printed, written to a file, or passed as a command argument. Automatic publication was not requested and `publish_on_push_accepted` was false.

The credential's actual `auth_mode` is `http_extra_header`. The current skill explicitly permits ordinary Git for `work_proxy`, but the available documentation does not specify the header construction/encoding for `http_extra_header`; it directs that credential object through the missing source helper's hidden stdin. No Basic/Bearer header was guessed, and no authenticated source read or push occurred. The repository has not been inspected, so whether it contains starter files remains unknown.

Earlier notes did not preserve exact attempted helper resource URIs. To rule out confusing the skill directory with the plugin root, these precise paths were checked once and both failed to read:

- `skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/scripts/site-workflow.mjs`
- `skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/scripts/project-setup.mjs`

Native version-save tools explicitly permit an omitted archive when local packaging cannot complete and remote build fallback is required. That route still needs the exact pushed source branch HEAD and a valid build/D1 declaration. It does not supply the missing enabled-D1 or migration metadata contract. The remaining concrete recovery paths are the supplied helper/starter becoming available, a documented equivalent source/auth/build contract, or a returned `work_proxy` source credential plus usable integration files in the source repository. No Site was published or audience changed during this investigation.

The known starter `package.json` also supplies no package-recovery route for the Sites integration. It names `@cloudflare/vite-plugin`, `vinext`, and `wrangler`, but the starter README locates the Sites integration and its vendored license in local `scripts/vite/`. Those generic public dependencies do not establish the missing Sites-specific D1/artifact contract; no unverified package was installed as a substitute.

## Concrete restoration and resumption sequence

Restore the supplied Sites source/build helpers and complete Vinext starter, including its local `scripts/vite/` integration. The enabled `d1` declaration and generated migration metadata must come from that integration or an authoritative documented equivalent. The current credential mode is `http_extra_header`, so source access also needs the documented helper or an authoritative equivalent auth contract. This is an environment/tooling requirement, not a new game-design decision or a request to broaden sharing.

Once the files are available:

1. Reuse `appgprj_6b0d9e90cdfc819189d70e26ce2587ce`, refresh its source credential only if needed, and open a separate Sites checkout through `node <plugin-root>/scripts/site-workflow.mjs --project-id appgprj_6b0d9e90cdfc819189d70e26ce2587ce`. Supply the complete credential through the helper's hidden stdin. Preserve the GitHub development remote.
2. Prepare the supplied starter separately with `node <plugin-root>/scripts/project-setup.mjs`, then integrate its hosting configuration with the verified game source. Do not overwrite the engine, private projections, recovery logic, or working UI with starter placeholders.
3. Run `install-dependencies.mjs` if dependency inputs change. Configure D1 from the recovered contract, generate migrations with `npm run db:generate`, and inspect/commit the SQL and Drizzle metadata for both `rooms` and `replay_budgets`.
4. Build using `node <plugin-root>/scripts/build-site.mjs`, verify the generated Worker/hosting/migration output, and perform local migration checks using the supplied instructions. No request-time DDL belongs in production.
5. Resume managed browser QA only after evidence that the preview relay recovered. Complete hosted identity/storage, six-seat access, device/accessibility, capacity, and restore checks at their appropriate stage; record any remaining unverified gate.
6. Package exact committed source through the source helper and retain its returned commit SHA/archive. Preserve owner-only access and use the native private publication flow. Report a live URL only after a successful deployment result, then verify invited-friend join/resume with the authorized sharing setup.

Native remote-build fallback can replace local artifact packaging when documented conditions apply; it does not waive correct D1 declarations, source provenance, or release verification. The expected origin remains unpublished.

## Sources

- [Sites skill](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/SKILL.md)
- [Storage reference](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/references/storage.md)
- [Vinext starter README](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/templates/vinext-starter/README.md)
- [Worker starter build script](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/templates/worker-esm-starter/scripts/build.sh)
- [Worker starter artifact validator](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/templates/worker-esm-starter/scripts/validate-artifact.mjs)
- [Managed preview reference](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/references/preview/managed.md)
- [Troubleshooting](skill://plugin_connector_1p_689987207de08191979cf68eca2941c6/sites/references/troubleshooting.md)
