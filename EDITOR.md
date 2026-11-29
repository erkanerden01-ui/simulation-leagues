# Match entry preparation

- Public static preview: editor.html. It does NOT write to production.
- rosters.json: 52 distinct clubs, 6 verified official club sources as of 2026-11-29; other clubs pending.
- Selected 18 are suggestions from official A-team membership, prioritized by historical simulation goal/assist involvement, not official match-day lineups. Match staff can adjust within the official list.
- No goal minute field. Match score derived from events. Own goals count for the benefiting team, not the scorer ranking. Non-normal goals have no assist.
- Next step: isolated authenticated backend, server-side role and match validation, immutable audit trail, approved publishing. Do not expose admin credentials in static files.
- Keep historic data unchanged; use roster snapshots per match. 
