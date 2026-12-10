# Design direction: recorded dead reckoning

The audience is an engineering reviewer watching a presentation. The primary
interaction is selecting a recorded situation, then following the same timestamp
across pose, lane support, residual gains and error traces.

The one-screen arrangement follows the interaction pattern of the Path Planner
Workbench reference. It is a recorded-estimator viewer; it has no planner runtime,
fault injection or closed-loop steering claims.

Palette: white #FFFFFF, pale blue #EEF3F7, navy ink #183248, dark Canvas #172631.
Method colours carry identity: B grey, C1 blue, Gate green, C2 purple, G2 amber.
Reference uses white/dashed geometry on Canvas. Light UI text uses darker colour
variants for contrast. System/Avenir/Segoe UI fonts avoid external dependencies.

```text
header: title / study results / guide / fullscreen
architecture: B → C1 → Gate → C2
cases and layers | motion or lane Canvas    | sampled errors
case context     | playback / dropout band | Gate and support
                 | two synced error charts| clip results
```

At desktop widths the page fills one viewport and sidebars scroll independently.
Tablet/mobile layouts retain the same controls and stack the content vertically.
No automatic animation runs until the user starts playback.

The dark road is a schematic orientation cue with a declared nominal width.
Recorded lane samples remain separate, support gaps remain visible and axis units
are never stretched to exaggerate an improvement. Motion and Lane modes separate
world pose comparison from common-query lane comparison. The C2 near-pair inset
explicitly labels lateral magnification. Colours, names and endpoint bars keep
small coincident trajectories interpretable without altering the data.

Telemetry updates at recorded sample changes. Canvas poses can interpolate for
visual continuity; the sampled scientific metrics do not interpolate. The two
charts share the playback time and preserve null-data gaps. The return badge
separates scheduled camera availability from an accepted observation.
