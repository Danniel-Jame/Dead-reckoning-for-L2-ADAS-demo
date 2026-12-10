'use strict';
window.DRData = (() => {
  const bundle = window.DEMO_DATA;
  if (!bundle || bundle.version !== 'demo_v2') throw new Error('Missing DR replay bundle v2. Run demo/exporter/export_demo.py.');
  const finite = Number.isFinite;
  const wrap = a => Math.atan2(Math.sin(a), Math.cos(a));
  function indexAt(frames, time) {
    let lo = 0, hi = frames.length;
    while (lo < hi) { const m = (lo + hi) >>> 1; if (frames[m].t <= time + 1e-10) lo = m + 1; else hi = m; }
    return Math.max(0, lo - 1);
  }
  function visualPoses(scenario, index, time) {
    const a = scenario.frames[index], b = scenario.frames[Math.min(index + 1, scenario.frames.length - 1)];
    const u = b.t > a.t ? Math.max(0, Math.min(1, (time - a.t) / (b.t - a.t))) : 0;
    const poses = {};
    for (const [name, p] of Object.entries(a.poses)) {
      const q = b.poses[name] || p;
      poses[name] = [p[0] + (q[0] - p[0]) * u, p[1] + (q[1] - p[1]) * u, p[2] + wrap(q[2] - p[2]) * u];
    }
    return poses;
  }
  function phase(s, f) {
    if (f.t < s.dropout.start_s) return { key: 'before', title: 'Camera available', detail: 'Before the scheduled interruption' };
    if (f.t < s.dropout.end_s) return { key: 'dropout', title: 'Camera dropout', detail: '+' + Math.max(0, f.t - s.dropout.start_s).toFixed(2) + ' s without camera' };
    const camera = s.camera;
    if (camera.reacquired === true && finite(camera.delay_s) && f.t >= s.dropout.end_s + camera.delay_s)
      return { key: 'return', title: 'Camera reacquired', detail: 'Recorded return after ' + camera.delay_s.toFixed(2) + ' s' };
    return { key: 'waiting', title: 'Camera allowed again', detail: camera.reacquired === false ? 'No accepted return within the recorded check' : 'Acceptance event is not exported in this case' };
  }
  function series(s, method, field) { return s.frames.map(f => [f.t, f.metrics[method]?.[field] ?? null]); }
  function laneCount(frame, method) { return frame.lanes[method]?.support_mask.filter(Boolean).length ?? null; }
  function supports(s, mode) { return mode === 'motion' ? s.has_motion : s.has_lane; }
  function worldPoint(pose, p) { const c = Math.cos(pose[2]), s = Math.sin(pose[2]); return [pose[0] + c * p[0] - s * p[1], pose[1] + s * p[0] + c * p[1]]; }
  function localPoint(origin, p) { const c = Math.cos(origin[2]), s = Math.sin(origin[2]), x = p[0] - origin[0], y = p[1] - origin[1]; return [c * x + s * y, -s * x + c * y]; }
  return { bundle, finite, wrap, indexAt, visualPoses, phase, series, laneCount, supports, worldPoint, localPoint };
})();
