# CODM Overdrive — Module H: Tactical Map Intelligence

An interactive Call of Duty: Mobile (Global) multiplayer map-intelligence module: map explorer, grenade lineups, positions, routes, Search & Destroy playbooks, playstyle coach, counter-strategies and map-knowledge training.

It is a static web app with **no build step**. All tactical content lives in `data/*.json` and loads when the page opens, so you can update data without rebuilding the application.

## Run it

```bash
cd map-intel
python3 -m http.server 8080       # then open http://localhost:8080
npm test                          # 36 tests + data validation (Node 20+)
node scripts/validate-data.mjs --verbose   # list every warning
```

Browsers block data loading from `file://`, so serve the folder over HTTP (any static host works, including GitHub Pages).

See `docs/ENGINEERING-REVIEW.md` for the second engineering review: integration, calibration limits, test coverage and next steps.

## Data status: read this first

The included data is a **seed draft**. Every map, position, route and lineup is marked `unverified`, `confidence: low`, `source: src-seed`.

- Map geometry is a **schematic approximation**, not the official layout. Callout names follow common community usage but have not been checked against the current season.
- No lineup has a demonstration, so none is shown as verified.
- Competitive pool membership is marked low-confidence. Pools change by season and by organiser.
- Route lengths and travel times are left empty until they are measured in-game.

To make the data accurate, take an in-game minimap capture and calibrate it (**Data & Sources → Calibrate**). Then correct positions in **Explorer → Edit mode** and verify entries with a demonstration (**Data & Sources → Verify an entry**). Use **Export merged map file** to download the corrected map, then commit it to `data/maps/`.

## Tabs

| Tab | What it does |
|---|---|
| Maps | Map database: detailed maps, versions, season checks, plus separate **competitive pool** and **public matchmaking** tables |
| Explorer | Zoom, pan and pinch on an overhead map. Toggle layers (callouts, spawns, objectives, lanes, engagements, routes, positions, sightlines, grenade trajectories, grid). Switch mode and attacking/defending, filter position and route types, and use edit mode |
| Lineups | Searchable grenade library with filters (map, mode, category, equipment, side, verification), favourites and a 5-step practice checklist |
| Positions | Searchable position database with counter warnings (grenade, alternate angle, flank) |
| Routes | Separate attacking and defending route maps |
| S&D Playbook | 9 attacking and 9 defending plays per map, linked to routes, positions and lineups |
| Coach | 6 profiles scored for each map and mode, with recommendations and a match review that may suggest a different playstyle |
| Counters | Counter-strategy database linked to the matching positions, routes and lineups on each map |
| Training | 7 generated question types. Accuracy, streak and mastery are tracked per skill and per map |
| Data & Sources | Security statement, versions, changelog, sources, validation, import/export, verification, season checks, image calibration and lineup submission |

## Data model (`data/`)

- `manifest.json`: data version, file list and changelog.
- `maps/<id>.json`: one detailed map with these fields:
  - `version` and `versionHistory`
  - `seasonVerification`
  - `modes`: the modes recorded for this map, each with a confidence. Never assume every mode.
  - `image`: either `schematic`, or `raster` with a calibration `matrix`
  - `traits`: 1–5 scores used by the coach
  - `defaultProv`
  - `layout.zones`
  - `callouts`, `spawns`, `objectives` (S&D bomb sites, HP hills, DOM flags, CTRL zones), `lanes`, `engagements`
  - `positions`, `routes`, `lineups`: each one records a `mapVersion`
  - `snd.attack` / `snd.defend`
- `catalogue.json`: every catalogued map, with public and competitive pool flags.
- `modes.json`, `equipment.json`, `sources.json`, `playstyles.json`, `counters.json`, `coach-rules.json`, `playbook-templates.json`.

Coordinates run from 0 to 1000 on both axes, with x pointing east and y pointing south. Facing is a compass bearing (0 = north).

### Provenance and honesty rules (enforced by `js/validate.js`)

- Every annotation resolves to `{source, date, confidence, status}`, either from its own `prov` or from the map's `defaultProv`.
- `status: verified` requires a non-seed source and `prov.evidence.{media, verifiedOn (YYYY-MM-DD), verifiedBy, season, gameVersion}`. Repo-path media must exist. Otherwise it is an error, and the entry is displayed as unverified.
- A verified status that exists only in a browser's local overlay is displayed as *unverified (pending review)*. It counts as verified only once it is committed to `data/` through a reviewed pull request.
- Local overlays are pinned to the map version they were made on. After the map version changes they are not applied.
- Calibration aligns an image only and never changes any status.
- URLs must be https/http or repo paths. `javascript:` and similar schemes are rejected.
- An annotation whose `mapVersion` differs from the map's current `version` is **stale**. It is hidden by default and listed in the validator.
- A `modes` entry must be recorded as supported on that map.
- A route's `measured` length or time must include a `method` and a `date`.
- Fields that imply live-game data (`liveEnemy`, `radar`, `wallhack`, …) are rejected.

### Updating without a rebuild

1. **Edit the JSON** in `data/` and redeploy the static files. Bump `version` on a map when its layout changes; old annotations then show as stale until you re-check them.
2. **Or import a pack in the app.** A pack is a partial JSON merged by `id` (use `"_delete": true` to remove an entry). It is validated before it is accepted and stored in a local overlay, for example:

   ```json
   { "maps": { "firing-range": { "callouts": [ { "id": "c-tower", "pos": [505, 198] } ] } } }
   ```

## Security

This is a study tool for use **away from active gameplay**. It has no connection to the game client, its servers, memory or network traffic. It offers no live enemy tracking, radar manipulation, wallhacks, hidden information, automated inputs or anti-cheat circumvention. Overlays contain only static map knowledge that is available through normal play.
