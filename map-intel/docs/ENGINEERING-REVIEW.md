# Module H: second engineering review

**Status:** awaiting product-owner approval. PR #1 stays a **draft** and must not be merged.
**Date:** 2026-12-02 · **Scope:** `map-intel/` only. The root application (`index.html`, `style.css`) has not been changed; its diff against `main` is empty.

---

## 0. Summary

| Area | Verdict |
|---|---|
| Integration with CODM Overdrive | **Blocked: no master specification found.** There is no Android app or dashboard code in this repository, and none in the other 19 repositories this account can access. Below is a proposed integration contract, which needs your confirmation. |
| Data accuracy | All 69 seed annotations remain **unverified**. Four defects that could have made data *appear* verified or current were found and **fixed** (§2). |
| Calibration | Works as designed, but a two-point fit **cannot detect its own error**, and it currently aligns images to *unverified* reference coordinates. It never changes any status (tested). A redesign is recommended (§3). |
| Tests | 10 → **36**, all passing. Two of the original tests were weaker than they looked (§4.1). |
| Accessibility | 35 automated WCAG 2 A/AA violations → **0**. Map features are now keyboard-operable. |
| Game interaction | **None.** The only network call is to the app's own `data/` folder, now enforced by a Content-Security-Policy (§4.5). |

---

## 1. Protecting the existing product architecture

### 1.1 What exists

- `DDRNFinch/Practice` on `main` contains only `index.html` (5 lines, "EVIA" starter) and `style.css`. Neither is CODM-related, and neither was changed.
- I searched the code and repository names across all 20 repositories this account can access for "CODM" and "Overdrive". Nothing matched. There is **no Android project, web dashboard, or Modules A–G / I+ specification** available to me.
- The only specification I have is the Module H text you supplied. It names a "match review" ("Allow the AI to recommend changing playstyle during a match review"), which suggests another module owns match data. I cannot see that module.

**I therefore cannot confirm *exactly* how `map-intel/` integrates.** To do that I need the CODM OVERDRIVE master specification, plus the location of the Android app and the main web dashboard (repository or folder).

### 1.2 Proposed integration contract (pending the spec)

`map-intel/` should become a **feature module that a host application mounts**, not a separate app. The standalone `index.html` would be kept only as a development harness.

```
┌──────────── Host: CODM Overdrive web dashboard / Android app ────────────┐
│  shell (nav, auth, theme) · user store · content service · match history │
│                │ mountMapIntel(el, services)                             │
│  ┌─────────────▼──────────── Module H ─────────────────────────────────┐ │
│  │ UI views + MapView (web)                       ← replaceable per host │ │
│  │ core: validate · merge · coach · training · geometry (pure, no DOM)  │ │
│  │ content contract: data/*.json + JSON Schema (versioned)              │ │
│  └──────────────────────────────────────────────────────────────────────┘ │
└──────────────────────────────────────────────────────────────────────────┘
```

| Layer | Files | Reuse in web dashboard | Reuse in Android |
|---|---|---|---|
| Content contract | `data/*.json`, rules in `js/validate.js` | As-is | As-is: same JSON, delivered as versioned packs |
| Core logic (no DOM) | `validate.js`, `merge.js`, `coach.js`, `training.js`, `geometry.js` | As-is | Through a WebView, or ported to Kotlin with the same tests as the spec |
| Map renderer | `mapview.js` | As-is | WebView (v1), or native Canvas/Compose later |
| Views | `js/views/*` | Embedded under a host route, e.g. `/maps/*` | WebView (v1) |
| **Must be replaced by host services** | `main.js` (router/shell/nav/banner), `storage.js` (localStorage), theme tokens in `app.css`, the coach's own match-entry form | Host shell, host user store, host design system, host match history | Same |

The required refactor is small and mechanical. `main.js#boot()` becomes:

```js
mountMapIntel(element, { dataSource, userStore, matchHistory, navigate, user })
```

`store.js` and `storage.js` would then receive their dependencies instead of calling `fetch` and `localStorage` directly.

### 1.3 Avoiding a permanently disconnected second app

- No new top-level application, deployment, login or database is introduced. Module H runs inside the host's shell.
- User state (favourites, practice checklists, training results, match history) moves to the host's user store, keyed by `entryId + mapVersion`.
- The coach's match review should **consume the host's match records**. A second match-entry form would duplicate the other module.

### 1.4 Questions only you can answer

1. Where are the CODM OVERDRIVE master spec, the Android app and the main web dashboard?
2. What tech stack does the host use (e.g. React or another framework on the web; Kotlin/Compose, Flutter or React Native on Android)?
3. Is there a backend (auth, user data, content delivery)? If not, should content packs be served as static files from this repository?
4. Who may approve a verification: you only, or nominated reviewers?

---

## 2. Protecting data accuracy

### 2.1 Current data state (unchanged by this review)

- 3 detailed maps, all `fr/so/su-schematic-1`: geometry is schematic, `status: unverified`, `confidence: low`, `source: src-seed`.
- 69 positions, routes and lineups: **all unverified**. 0 lineups have demonstration media.
- 40 callouts and all zones, spawns and objectives inherit the map's `unverified` default.
- Competitive pool flags: `confidence: low`, with no rule set cited.
- Route lengths and times: none published (`measured: null` on all 26, enforced by a test).
- `manifest.currentSeason` and `currentGameVersion` are `null`, so no season check can be shown as current.
- **No map data was added, inferred or expanded in this review.**

### 2.2 Defects found and fixed

Each defect was reproduced with a probe against the real store before it was fixed. Each fix has a regression test.

| # | Defect (before) | Fix |
|---|---|---|
| D1 | An imported pack could self-declare `status: verified` with `media: "x"`, and the UI showed **verified**. | A verified status set only in the local overlay is displayed as *unverified (local claim, pending review)*. Only data committed to `data/` through a reviewed PR can display as verified. |
| D2 | Verification required only media and a date. Season, game version and verifier were optional. | Every verified entry now requires `evidence.{media, verifiedOn (YYYY-MM-DD), verifiedBy, season, gameVersion}` and a non-seed source. A season check requires `{season, gameVersion, date, by, source}`. |
| D3 | `javascript:` URLs were accepted in sources, media and images. | A URL policy (https, http or repo path only; `data:image/*` only for calibration images) is applied in both the validator and the renderer. |
| D4 | Local edits made on map version *N* were silently applied after the map changed to version *N+1*. | Overlays are pinned with `_baseVersion`. After a version change they are **not applied** and are reported as orphaned (startup notice, explorer badge, validation warning). |
| D5 | The validator could not check whether evidence exists. | `validate-data.mjs` fails a verified entry whose repo-path evidence file is missing. |

### 2.3 Stale data is now visibly identifiable

- **Annotation from an older map version:** hidden by default. When the user chooses to show it, it is drawn grey and dashed, its screen-reader label says "stale", and its detail panel shows a red **STALE** badge. The explorer header counts stale items.
- **Season check older than `manifest.currentSeason`:** the badge reads "checked for S10 – stale", and the validator warns.
- **Calibration made for an older map version:** the map note reads "STALE calibration", and the validator warns.
- **Local overlay made for an older map version:** the edits are not applied, and the user sees a badge and a notice.

---

## 3. Calibration review

### 3.1 How it works

The user clicks two image points, `p1` and `p2`, and pairs them with two callouts whose map coordinates are `q1` and `q2`. Treating each point as a complex number `x + iy`:

```
a = (q2 − q1) / (p2 − p1)      # |a| = uniform scale, arg(a) = rotation
b = q1 − a·p1                  # translation
T(p) = a·p + b                 # similarity transform
SVG matrix(aᵣ, aᵢ, −aᵢ, aᵣ, bᵣ, bᵢ):  x' = aᵣx − aᵢy + bᵣ ,  y' = aᵢx + aᵣy + bᵢ
```

The transform has 4 degrees of freedom and two point pairs supply 4 equations, so the system is **exactly determined**. The fit always passes through both reference points with zero error. That means it gives **no measure of its own accuracy**.

### 3.2 Limitations (each verified by a test using an independent third check point)

| Screenshot difference | Handled? | Test result |
|---|---|---|
| Cropping / offset | ✅ Exact | residual < 1e-6 |
| Uniform scale (different resolution, same aspect) | ✅ Exact | residual < 1e-6 |
| Rotation (any angle) | ✅ Exact | residual < 1e-6 |
| Mirrored image | ❌ Cannot be represented | check point > 100 units off |
| Non-uniform stretch (aspect-ratio change, squashed export) | ❌ | > 20 units off at a 25% stretch |
| Perspective (photo of a screen, tilted 3D overview) | ❌ | not representable |
| Lens / fisheye / curved-edge display distortion | ❌ | not representable |
| Click imprecision | ⚠ Amplified | Error is amplified when the two reference points are close together |

**The most serious limitation is that the reference coordinates are themselves unverified seed values.** Calibration currently scales and rotates a *real* screenshot to fit *invented* points. If the seed points are wrong, the image gets warped wrongly. Calibration aligns the picture. It does not and cannot verify the geometry.

### 3.3 Safeguards now in place

- Saving a calibration changes **no status** (tested).
- The map note reads: *"Image aligned (two-point-similarity, date) – alignment only; annotation positions remain unverified"*.
- A calibration must record its `method`, `date`, `refs` (image *and* map coordinates), `mapVersion`, the reference status, and the capture season and type. The validator enforces this and always warns that alignment verifies nothing.
- `data:` URLs are refused in the URL field. Uploaded images over 2.5 MB trigger a warning, and a failed browser-storage save is now reported to the user.

### 3.4 Screenshot required for accurate calibration

**I have not confirmed which map views CODM Global currently offers.** Step 1 of verification is to check this in a private match. The capture must be:

- **The whole map in one view, north-up and unrotated.** The in-match corner minimap is normally cropped around the player and may rotate with the player, so it is unsuitable unless rotation is turned off and the whole map is visible.
- **A native device screenshot** (PNG). No photo of a screen, no cropping, no rescaling, and no images recompressed by social media.
- **Taken in a private match or lobby view**, with no live-match information on screen.
- **Recorded with:** device model, screen resolution, CODM Global game version, season and date.
- **Reference features unobstructed by HUD elements**, and as far apart as possible (ideally opposite corners).

### 3.5 Recommended redesign (not implemented; awaits approval)

1. **Make the image the authority.** For each verified map version, set one canonical capture as the coordinate frame (image pixels normalised to 0–1000). Then re-place annotations on it, rather than fitting the image to seed points.
2. Calibrate other screenshots with **at least 3 control points and a least-squares affine fit** (6 degrees of freedom, which handles non-uniform stretch). Report the RMS residual and **reject fits above a threshold**, for example 10 map units. Use a separate held-out check point.
3. Detect mirroring (a negative determinant) and refuse the fit.

---

## 4. Implementation review

### 4.1 Tests: 10 → 36 (all passing)

The original 10 tests check merging, validation and one calibration case. Two of them were weaker than they appeared:

- The original calibration test checked only the two reference points, which pass **by construction**. It could not have failed.
- The original "verified claims" test treated media plus a date as sufficient evidence. That assertion is now tightened.

New file: `scripts/test-review.mjs` (26 tests). It runs the real store against the shipped data files.

| Requested area | Tests |
|---|---|
| Data versioning | version bump makes annotations stale; re-tagged entries become current; overlays pinned to their base version; stale season check; a season check must include game version |
| Calibration | exact on its own references (cannot self-detect error); rotation, scale and crop recovered; mirroring fails; non-uniform stretch fails; calibration never changes status; calibration record required; stale-calibration warning |
| Import/export | export→import round trip is identical; a partial pack merges by id and records its base version; invalid packs are rejected and the overlay is left untouched (bad mode, out-of-bounds, `javascript:` URL, live-game field); `_delete` cannot break playbook references |
| Stale annotations | hidden by default, included on request, warned per entry |
| Invalid verification evidence | each of the 5 required fields; seed source; unsafe media; malformed date; shipped bad evidence is an error and displays as unverified; a local claim stays unverified; fake-evidence import rejected; valid repo evidence displays verified |
| Honesty invariants | the shipped data has 0 errors and nothing verified; no route publishes an unmeasured length or time |

Run: `cd map-intel && npm test`.

### 4.2 Accessibility

Audited with axe-core 4.10 (WCAG 2 A/AA) on all 10 tabs, plus a keyboard test.

| Finding | Before | After |
|---|---|---|
| Selects without accessible names (critical) | 31 | 0 |
| Form inputs without labels (critical) | 3 | 0 |
| Colour contrast (danger button) | 1 | 0 |
| Map features reachable by keyboard | **No** | Yes: Tab moves between features, Enter/Space selects, focus ring visible |
| Toasts announced to screen readers | No | Yes (`role="status"`) |
| Current tab exposed | No | `aria-current="page"` |

Remaining gaps: route types are told apart by colour on the map, though the text labels are in the list and chips. The pulse animation ignores `prefers-reduced-motion`. Map labels become small at full zoom-out. A manual screen-reader pass (TalkBack/VoiceOver) has **not** been done.

### 4.3 Mobile usability

- No horizontal overflow at 390 px on any tab (tested). The map appears first on narrow screens.
- **Issue:** the map uses `touch-action: none` to make pan and pinch work. A one-finger swipe on the map therefore pans the map instead of scrolling the page. On phones the map fills the width, so the user must scroll from the controls beside or below it. **Fix (pending approval):** either one-finger page scroll with two-finger map pan, or a fixed-height map with a "focus map" toggle.
- The explorer's control panel is long on phones and should collapse into a sheet.
- Text at 11–12 px is below a comfortable mobile reading size.

### 4.4 Data persistence

- All user state (overlay edits, favourites, practice, training, match history) lives in **this browser's localStorage only**. It is not shared across devices, it is lost if site data is cleared, and the quota is roughly 5–10 MB. Calibration images stored as `data:` URLs can exhaust that quota.
- Fixed: overlay saves now report storage failure to the user instead of failing silently.
- Remaining:
  - Only the overlay can be exported. Training, favourites, practice and matches cannot.
  - Corrupted stored JSON is replaced by defaults without warning.
  - These need host user storage (§1.3).

### 4.5 Security and reliability

| Item | Status |
|---|---|
| XSS via data strings | All data-derived text goes through `esc()`, and links and media now go through the URL policy |
| Content-Security-Policy | **Added:** `script-src 'self'`, `connect-src 'self'`, `object-src 'none'`, `frame-src 'none'`, `form-action 'none'`, `base-uri 'none'` |
| Untrusted packs | Validated before acceptance; cannot self-verify (D1) |
| Pack authenticity | ⚠ No signing. Trust comes only from PR review of `data/`. The host content service should serve signed or hashed packs. |
| Inline style colour values from data | Escaped but not format-checked. Low risk under the CSP. |
| One malformed map file | ⚠ Stops the whole app from loading. Should degrade per map. |
| Data file versioning | ⚠ Files carry no `schemaVersion`, so future migrations are risky (§5.6). |
| Offline use | ⚠ No service worker yet |

### 4.6 Interaction with CODM: confirmed none

- **Network:** exactly one call site, `fetch('data/…')` in `js/store.js`, which reads the app's own files. The CSP now blocks any other connection at browser level. There are no WebSocket, beacon, postMessage, `eval`, iframe or third-party scripts.
- **Game:** no access to the CODM process, memory, files, network traffic, inputs or anti-cheat. A web page has no such capability.
- **Files:** only files the user picks through a file input (JSON packs, calibration images) are read. Exports are user-initiated downloads.
- **Overlays:** nothing is drawn over the game. The app shows only static map knowledge.
- **Android constraints to keep when integrating:** no `SYSTEM_ALERT_WINDOW` overlay over the game, no AccessibilityService automation, no screen capture or recording while CODM is running, and no reading of game storage. The validator rejects live-gameplay fields (`liveEnemy`, `radar`, `wallhack`, …).

---

## 5. Next development stage

### 5.1 Complete (usable as-is)

- Data contract, validator and honesty rules (verification evidence, URL policy, stale detection, version pinning).
- Runtime data loading and validated pack import/export, with no rebuild needed.
- Explorer (pan, zoom, pinch, keyboard, layers, mode and side switching), plus the lineup, position, route, S&D, counter, coach and training views.
- 36 automated tests and a data-validation CLI.

### 5.2 Prototype-only

- The standalone shell: `main.js` router, header and banner, and `storage.js` localStorage persistence.
- The two-point calibration (needs the §3.5 redesign before it can support verification).
- The coach's match-entry form (should consume host match history) and the rule-based coach logic (no AI model).
- The in-app verification workflow. It records *claims*; the real review step is a PR.
- The schematic map geometry renderer, which stands in until canonical captures exist.

### 5.3 Unverified (everything in the content)

- All geometry, callouts, spawns, objectives, lanes and engagement areas for all 3 maps.
- All 19 positions, 26 routes and 24 lineups, and all 54 S&D plays.
- Map mode availability, and competitive pool membership for 6 maps.
- Map names and origins in the catalogue of 24 maps (medium confidence, no citation).
- The current season and game version (not set).

### 5.4 To integrate into the main application

The mount API, host shell, host auth, host user store, host match history, the host content service (versioned packs), a reviewer role for verification, and the Android WebView container with its compliance constraints.

### 5.5 Recommended sequence

1. **Decisions (blocking):** provide the master spec and the host locations; choose the tech stack; decide who reviews verifications.
2. **Freeze the data contract:** JSON Schema files, `schemaVersion`, migration of the 3 existing seed files. No new data.
3. **Make the module mountable:** add `mountMapIntel()` with injected services; keep the harness.
4. **Integrate into the web dashboard:** route, shell, auth, user store, match history.
5. **Build the verification pipeline:** canonical coordinate frame, ≥3-point calibration with residual and mirror rejection, an evidence store, and reviewer approval (`pending-review` → `verified`).
6. **Pilot one map end to end (Firing Range):** confirm the available in-game view, capture, re-place geometry, verify callouts, then verify a few lineups with video. Measure accuracy against held-out check points.
7. **Android:** WebView embed of the same module and packs, following §4.6 constraints. Later decide whether native rendering is worth it.
8. **Fix mobile and accessibility follow-ups:** touch scroll, collapsible controls, reduced motion, screen-reader pass.
9. **Only then** expand the number of maps, each through step 6.

### 5.6 Database schema changes needed

| Change | Why |
|---|---|
| `schemaVersion` in every file, plus migration scripts | Safe evolution, and host/Android compatibility |
| `prov` on **each** callout, zone, spawn, objective, lane and engagement (not only the map default) | Callouts must be verified one at a time |
| A `status` value of `pending-review`, plus `reviews[]: {reviewer, date, decision, notes}` | Replaces the local-claim display rule; separates claim from approval |
| A standard `evidence` object: `{media, mediaType, verifiedOn, verifiedBy, season, gameVersion, device, resolution, method, notes}` | Requirement 2 (source, date, version/season, evidence) |
| Map `coordinateFrame: {captureId, imageSize, normalisation, season, gameVersion}` | The canonical-capture redesign (§3.5) |
| Calibration `controlPoints[] (≥3)`, `checkPoints[]`, `method: affine-lsq`, `rmsError`, `maxError`, `device`, `resolution` | Calibration with a measurable error |
| Map version tied to game version: `validFrom` / `validTo` season | Season-based stale detection |
| `pools.json`: `{organiser, ruleset, url, season, date, maps[{id, modes}]}` | Competitive pools must cite a rule set; removes the flags from the catalogue |
| `modeAvailability: [{mode, season, source, date}]` per map | Mode support changes by season |
| Route `measured: {length_m, time_s, method, date, gameVersion, movementProfile}` | Times depend on weapon and perks |
| User data removed from the content schema, keyed `entryId + mapVersion` | Host user store; survives content updates |
| ID stability rules (never reuse an id; deprecate rather than delete) | Favourites, practice and training history must survive updates |
