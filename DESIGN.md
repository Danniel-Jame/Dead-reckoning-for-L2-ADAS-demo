# Design direction

Audience: engineering management and algorithm/verification teams. Job: understand recorded estimator behavior, then inspect aggregate evidence.

Palette: cloud #F3F6FA, navy #20344B, white #FFFFFF, C1 blue #5574C8, C2 teal #087F83, warning amber #A96316. Reference uses neutral dashed grey. Color carries model identity; text and symbols also carry meaning.

Type: Google Sans Flex when installed, with Avenir Next/Segoe UI/sans-serif fallbacks. No external fonts. Headings 30/26 px, panel titles 17 px, content 13–14 px, tabular numeric data. Content is left-aligned with restrained line length.

Desktop:

```text
sidebar | workspace breadcrumb / offline data
        | title / context
        | scenario selector / metadata
        | masked BEV          | signed-error chart
        |                     | current diagnostics
        | shared playback timeline
        | interpretation and provenance
```

Mobile: horizontal navigation, single-column panels, full-width scenario selection and compact playback controls. Tables scroll inside their own containers.

Review of initial direction: removed the generic KPI-card hero and decorative road perspective. The first view is measured geometry in a camera-origin BEV; no simulated lane ribbon implies ground truth. Overview uses a quiet pipeline diagram and two distinct metric domains. Borders separate functional regions, with no repeated shadow or gradient treatment.

Critique: visualization previews preserve missing-data gaps and distinguish model colors. Numeric traces can nearly coincide in ordinary cases; model toggles enable inspection without exaggerating differences. Chart SVG sizing was corrected to fill its container. Full-page screenshot review remains blocked by the sandbox browser launch restriction; do not claim visual QA complete.
