# Dead Reckoning Replay Workbench

One static screen for recorded motion and lane-geometry experiments. The UI uses
HTML, CSS and ordinary JavaScript; there is no backend, build step, CDN or browser
model inference.

## Open

Open **`demo/index.html`** or **`demo/ui/index.html`** in a browser. The JS data
bundle supports direct `file://` loading. Keep the folder structure intact.

For local HTTP hosting, from the project root:

```sh
python3 -m http.server 8000 --bind 127.0.0.1 --directory demo/ui
```

Then visit `http://127.0.0.1:8000/`. HTTP hosting is optional.

## One-screen presentation

- Left: 24 recorded cases, independent method/reference visibility and case context.
- Centre: HiDPI Canvas, camera state, Motion/Lane view, playback, timeline and two charts.
- Right: current motion/lane errors, three Gate gains, lookahead support, C2 near-pair diagnostics and clip results.
- **Study results** separates aggregate test/validation findings from selected clips.
- **Guide** explains frame conventions, metrics and schematic road graphics.
- **Source details** records the case selection, reference quality and artifact paths.

Keyboard: Space play/pause, left/right arrows step, R reset, F fullscreen.
Playback speeds are 0.5×, 1× and 2×; loop is optional. Controls retain causal
sample-and-hold for metrics. Pose interpolation is a display effect only.

## Recorded cases

| Case | Evidence shown | Scope |
|---|---|---|
| Motion residual | B/C1 pose error and optional Gate/C2 comparisons | Selected comma2k19 development-validation window |
| Adaptive correction | Large C1-to-Gate improvement with real alpha telemetry | Post-evaluation selected validation example |
| Lane geometry correction | Gate/C2 lane points, validity and preserved 0–1 m slope | Validation; frozen C2 transferred onto Gate |
| When lane support ends | Lookahead support loss and subsequent return | Frozen C2 test; original C1 upstream |
| Ford adaptation | B, frozen C1 and output-head G2 | One-log confirmation example |
| Cross-vehicle limitation | RAV4-source C1 versus B on Civic | Post-test selected high-damage target example |
| Gate: useful correction reduced | B 5.751 m / C1 0.805 m / Gate 3.093 m endpoint | Selected development-validation window |
| Physics remains better | B beats C1 and Gate at the endpoint | Selected development-validation window |
| Remaining motion error | Gate improves C1 but remains worse than B | Selected development-validation window |
| Motion and lane can disagree | Endpoint regresses while primary lane MAE improves | Paired development-validation window |
| Gate: little change | Nearly equal C1/Gate endpoint errors | Selected development-validation window |
| Lane correction: 1 s | Primary MAE 0.980 → 0.257 m | Frozen C2 test; selected strong improvement |
| Lane correction: 2 s | Primary MAE 0.133 → 0.121 m; prompt camera return | Frozen C2 test |
| Lane correction: 3 s | Partial support; primary MAE 1.385 → 0.800 m | Frozen C2 test |
| C2: lane regression | Primary MAE 0.073 → 0.406 m | Frozen C2 test; counterexample |
| No scorable lane support | Zero valid primary points; scores stay unavailable | Frozen C2 test; 1 s dropout |
| No accepted camera return | Valid dropout lane scores without accepted reacquisition | Frozen C2 test; 3 s dropout |
| Large remaining lane error | Primary MAE 2.124 → 2.210 m; limited support | Frozen C2 test; 2 s dropout |
| Lane support throughout | All six lookaheads supported during scored dropout | Frozen C2 test; 4 s dropout |
| Unchanged primary lane score | Both primary MAEs about 0.103 m | Frozen C2 test; 2 s dropout |
| Ford: physics remains better | Adapted C1 improves frozen C1 but remains worse than B | Adverse example from the same one-log confirmation |
| Civic → RAV4 | Reverse transfer direction; B 2.153 m / C1 4.767 m | Post-test selected target-vehicle failure |
| nuScenes: frozen transfer | B 0.231 m / frozen C1 0.481 m | Scene-0103; two-scene confirmation subset |
| nuScenes: adapted Gate head | 75-parameter Gate head gives almost no endpoint gain | Scene-0916; two-scene confirmation subset |

These examples are not representative frequency estimates. Their numbers are
case-specific, not the aggregate mean. The export currently has 2,612 display
samples. Context lengths follow the available recordings (usually about one
second before and after dropout). The expanded set covers 1, 2, 3 and 4 s interruptions; no extra context is fabricated.

## Scientific display conventions

- **Reference** is fused motion / lane pseudo-reference, not independent surveyed lane GT.
- **Motion** shows pose hypotheses in a common dropout-origin comparison gauge.
  Lane points, when shown, transform through their own estimator pose.
- **Lane** compares estimator-local curves at the same longitudinal query grid.
  Its vehicle glyph marks the query origin. Motion and Lane views intentionally
  answer different questions.
- Road ribbons and their 3.6 m width are illustrative. Only the coloured lane
  samples/masks are recorded estimator geometry. Invalid points break paths.
- C2 shares its upstream pose. It does not create an independent motion trajectory
  or extend lane support. C1+C2 and Gate+C2 are labelled separately.
- Gate telemetry is computed from the saved causal histories with the original
  frozen residual, feature calibration and epoch-8 checkpoint. No training is run.
  Displayed gains apply to the next propagation interval, not to a state rewind.
- `position_error_m` is instantaneous. Endpoint bars use the stored four-second
  endpoint. Lane MAE uses both common-valid 5/10 m points; it is not the aggregate
  session-macro primary MAE. Missing scores stay null / “—”.
- Lane summary bars use the original paired 5/10 m points across the whole
  dropout, before display resampling. They are checked against the frozen case
  scores. The live chart remains a sample-level diagnostic.
- A scheduled camera return is not an accepted observation. Return acceptance is
  displayed only when the artifact provides timing.
- Ford/cross-vehicle/nuScenes media stores XY and signed heading error, not full native yaw.
  Glyph orientation uses the reference-path tangent plus recorded heading error;
  scientific error values are retained from the source. The nuScenes adapted
  Gate output head has 75 parameters, distinct from the Ford C1 head (99).
  No alpha telemetry is invented for the motion-only transfer media.

## Export and check

Use the existing research environment:

```sh
OPENBLAS_NUM_THREADS=1 .venv/bin/python demo/exporter/export_demo.py
.venv/bin/python demo/exporter/validate_bundle.py
node demo/checks/test_ui.cjs
node --check demo/ui/app.js
node --check demo/ui/scene.js
```

The exporter writes `demo/ui/data/bundle.json`, its `bundle.js` counterpart,
`scenarios.json` and individual case JSON under `data/cases/`. No experiment
artifacts or model bundles are changed. Inputs are recorded with SHA-256 hashes.

The validator checks pose errors, masks, lane scores, Gate bounds/rates, C2 pose
identity and near-pair heading invariants. The old 94-file handover manifest is
kept unchanged. Some historical paths moved during repository reorganization;
these are reported separately rather than silently rewriting historical hashes.

### Browser verification

`checks/browser.json` records native Chromium DOM/Canvas interaction checks.
The CLI check page uses deterministic 16 ms callbacks because Chromium virtual
time does not reliably advance compositor rAF. Production `requestAnimationFrame`
is unchanged; these tests do **not** certify native 60 fps cadence.

To reproduce the native Chromium checks on a machine that permits launching Chrome:

```sh
node demo/checks/test_browser.cjs
```

The runner uses headless Chrome directly and does not need a debug socket.
Set `CHROME_BIN` if Chromium is not at `/opt/google/chrome/chrome`.
The recorded checks passed at 1440×900, 1024×768 and 390×844, with no
console errors. Screenshots and responsive results are under `demo/checks/`. Native-browser checks
cover case selection, seek, sample stepping, playback state, mode/layer switches,
null support, camera phases, dialogs and page overflow. Actual rendering cadence
still depends on host hardware, browser and display.

## Files

```text
demo/
  index.html                    entry point
  ui/
    index.html / styles.css     one-screen layout
    data.js                     timeline, phases and coordinate helpers
    scene.js                    2D Canvas renderer
    charts.js                   gap-preserving live Canvas charts
    app.js                      controls, telemetry and dialogs
    data/                       versioned bundle and per-case JSON
  exporter/
    export_demo.py              read-only artifact adapters and Gate inference
    validate_bundle.py          source and scientific-invariant checks
  schema/demo_bundle.schema.json
  checks/                       data, interaction and browser evidence
```
