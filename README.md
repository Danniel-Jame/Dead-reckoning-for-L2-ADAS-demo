# Vector — Motion research demonstration

An independent, English-language static dashboard for the B / C1 / C2 research project. It reads exported scientific results; it does not import estimator code, run models, change configuration, or write to experiment artifacts.

## Open the UI

Open `demo/ui/index.html` in a browser. The local `data/bundle.js` provides all data without fetch, network services, a CDN or a build step. Keep the folder structure intact.

For localhost, run this from the project root:

```sh
cd "/home/celine/Celine/Dead Reckoning for L2 Lateral Feature"
python3 -m http.server 8000 --bind 127.0.0.1 \
  --directory "/home/celine/Celine/Dead Reckoning for L2 Lateral Feature/demo/ui"
```

Visit **http://127.0.0.1:8000/index.html**. Stop with Ctrl+C. Use port 8001 if necessary. Only the UI directory is served.

When `--directory demo/ui` is used, do not append `/demo/ui` to the URL; that would request a non-existent path and return 404. Alternatively, opening `demo/ui/index.html` directly also works because the bundle is local and does not require a backend.

## Views and controls

- **Scenario explorer** opens first: real masked centerline BEV, synchronized signed-error chart, speed/lane-age/correction diagnostics and seek/play/pause/frame/speed controls. Select 5/10 m lookahead; toggle C1, diagnostic C2-v1 and C2-v2.
- **Project overview** separates B→C1 motion metrics from C1→C2 lane metrics and reports completion and limitations.
- **Evidence & methods** describes definitions, reference limitations, protocol identity, verification and input provenance.

Eight fixed mixed scenarios include a representative, improvement, regression, high-error, missing-support, no-reacquisition and two long-dropout examples across devices. Samples are not substitutes for aggregate results. Playback uses original query timestamps with sample-and-hold; no future interpolation, synthetic lane extension or inferred native-event status.

## Export and verify

```sh
.venv/bin/python demo/exporter/export_demo.py
.venv/bin/python demo/exporter/validate_bundle.py
node --check demo/ui/app.js
node --check demo/ui/charts.js
node demo/checks/test_ui.cjs
```

The exporter uses existing NumPy in the research environment but adds no dependencies. It only writes within `demo/`. UI runtime is ordinary HTML/CSS/JavaScript with no Python/backend dependency. The validator checks source hashes, all 94 prior handover file hashes, timestamp order, mask consistency and paired errors.

`charts.js` provides reusable SVG rendering; `app.js` composes common heading/table/legend components, views and playback state; `styles.css` centralizes tokens and responsive rules. Data schema is in `schema/`. Bundle v1 contains 688 frames across eight scenarios, approximately 0.8 MB per data format. Both JSON for inspection and JS for direct-file loading are generated.

## Verification status and limits

- PASS: bundle validation; 94 scientific handover hashes unchanged.
- PASS: Node syntax; application handlers across eight scenarios and three views; play/pause/seek/step/speed/visibility/lookahead controls; finite SVG output. These checks use DOM contract stubs, not a browser layout engine.
- SVG BEV and chart previews rendered with librsvg and inspected. These are visualization previews, not full-page screenshots.
- Browser rendering, real pointer/keyboard navigation and responsive layout remain **unverified in this sandbox**. Localhost launch was attempted but socket creation was denied (`PermissionError`). Chromium launch was attempted with a temporary user-data directory, but its crashpad socket operation was denied.
- Responsive CSS targets desktop, tablet and mobile; keyboard focus, skip navigation, labels and reduced-motion rules are provided. Actual visual/accessibility acceptance requires a browser.

Before presentation, open at 1440×900, 1024×768 and 390×844. Verify no horizontal page overflow, readable tables, visible focus and synchronized controls. Exercise all scenarios, empty support, every navigation tab, and end-of-playback restart. Confirm the UI reports aggregate improvements alongside worse cases and coverage limits.

No changes to backend logic or frozen scientific artifacts are required. A future browser-only visual fix should remain within `demo/ui/`.
