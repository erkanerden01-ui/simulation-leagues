# Simulation Leagues — passwordless match entry

Cloudflare Worker + GitHub Pages. No Supabase, no additional database. The editor is disabled until deployment is configured.

1. Create a free Worker named simulation-leagues-editor in the Cloudflare dashboard. Paste worker.js (ES module) into its editor.
2. Create a GitHub fine-grained personal access token restricted to erkanerden01-ui/simulation-leagues, Contents: Read and write. Use an expiry; renew before expiry. Do not put it in a URL, source file or browser.
3. On your Mac run: openssl rand -hex 32
4. In Worker Settings > Variables and Secrets, set two Secret bindings: GITHUB_TOKEN (fine-grained PAT) and EDITOR_KEY (the random 64-character hex value).
5. Deploy. Copy the assigned HTTPS workers.dev address. Set endpoint in editor-config.json to that exact Worker origin. Do not commit secrets.
6. Bookmark https://erkanerden01-ui.github.io/simulation-leagues/editor.html#<EDITOR_KEY> on the editor's computer. The fragment is not sent to GitHub; the frontend sends it only to the configured Worker via Authorization. Keep the link private. To revoke, replace EDITOR_KEY.
7. Verify no-key and incorrect-key rejection; verify valid-key access and then save a real, confirmed match (never invent a test result on production). GitHub Pages builds on the resulting personal-access-token commit. Completed matches can be corrected only through the explicit edit flow, with complete event history and a matching revision.

The Worker validates match identity, official selected rosters, scorer/assist, own goal rules and score consistency. It recomputes rankings, updates data.json and embedded index data in one Git commit, and uses a non-forced branch update to reject concurrent edits. No goal minute field. No writes to other repositories.

Roster coverage is incomplete: only 6 of 52 clubs have club-source status as of the existing roster file. Missing rosters remain blocked. Local draft data may remain on the editor device. Worker deployment and actual HTTP testing require Cloudflare access; local validation alone is not an end-to-end test.

### Missed penalties
The editor uses the same team roster and contribution sort as goal entry. Missed attempts are stored independently in `missedPenalties`, never included in `goalEvents` or player goal/assist totals. The Worker `/check` advertises `missedPenalties: true`; old deployments cannot accept such drafts and the editor blocks their submission rather than silently dropping data. Deploy the updated `worker.js` to the existing Cloudflare editor Worker with its existing secret bindings to enable saving. Completed matches with complete goal event history can be reopened after deploying a Worker advertising editMatches: true. Matches with incomplete archives stay protected. Manual records are preferred over caption-derived missed events for a match to avoid duplicate counting; caption coverage remains separate.

### Saved match corrections
Select a recorded match and click **Maçı düzenle**. The editor copies the existing goals, assists and missed penalties into a local draft. Add, remove, or use **Düzenle** to correct individual events; click **Değişiklikleri kaydet** to commit. Closing the edit does not change the stored result. The Worker checks the exact original revision before committing, recalculates derived statistics and keeps Git history. Unknown historical goal order is preserved. Deploy the current `worker.js` to the existing Cloudflare Worker and refresh the editor before testing. Do not create fictitious production matches for testing.
