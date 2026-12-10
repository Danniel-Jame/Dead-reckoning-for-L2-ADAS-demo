'use strict';
window.DRScene = (() => {
  const M = DRData.bundle.methods;
  const color = name => M[name]?.color || '#fff';

  function path(c, points, screen, { stroke = '#fff', width = 2, dash = [], alpha = 1 } = {}) {
    c.save(); c.strokeStyle = stroke; c.lineWidth = width; c.setLineDash(dash); c.globalAlpha = alpha;
    c.lineJoin = 'round'; c.lineCap = 'round'; c.beginPath();
    let open = false;
    for (const p of points) {
      if (!p) { open = false; continue; }
      const [x, y] = screen(p);
      if (!Number.isFinite(x + y)) { open = false; continue; }
      if (open) c.lineTo(x, y); else c.moveTo(x, y);
      open = true;
    }
    c.stroke(); c.restore();
  }

  function hash(n) {
    const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
    return x - Math.floor(x);
  }

  function sampleRoadAt(road, sTarget, cum) {
    if (road.length < 2) return { x: sTarget, y: 0, a: 0 };
    if (sTarget <= cum[0]) {
      const a = Math.atan2(road[1][1] - road[0][1], road[1][0] - road[0][0]);
      const d = sTarget - cum[0];
      return { x: road[0][0] + Math.cos(a) * d, y: road[0][1] + Math.sin(a) * d, a };
    }
    const last = road.length - 1;
    if (sTarget >= cum[last]) {
      const a = Math.atan2(road[last][1] - road[last - 1][1], road[last][0] - road[last - 1][0]);
      const d = sTarget - cum[last];
      return { x: road[last][0] + Math.cos(a) * d, y: road[last][1] + Math.sin(a) * d, a };
    }
    for (let i = 0; i < last; i++) {
      if (sTarget <= cum[i + 1]) {
        const span = Math.max(1e-6, cum[i + 1] - cum[i]);
        const u = (sTarget - cum[i]) / span;
        const x = road[i][0] + (road[i + 1][0] - road[i][0]) * u;
        const y = road[i][1] + (road[i + 1][1] - road[i][1]) * u;
        const a = Math.atan2(road[i + 1][1] - road[i][1], road[i + 1][0] - road[i][0]);
        return { x, y, a };
      }
    }
    return { x: road[0][0], y: road[0][1], a: 0 };
  }

  function drawScenery(c, road, screen, scale, worldShift, range) {
    if (road.length < 2 || !Number.isFinite(scale) || scale <= 0) return;
    const cum = [0];
    for (let i = 1; i < road.length; i++) {
      const dx = road[i][0] - road[i - 1][0], dy = road[i][1] - road[i - 1][1];
      cum.push(cum[i - 1] + Math.hypot(dx, dy));
    }
    const sMin = -range * 0.65, sMax = range * 1.45;
    const step = 14;
    const firstIdx = Math.floor((sMin + worldShift) / step) - 1;
    const lastIdx = Math.ceil((sMax + worldShift) / step) + 1;

    // Roadside delineator posts along outer shoulder (±4.85 m)
    c.save();
    for (let idx = firstIdx; idx <= lastIdx; idx++) {
      const sLocal = idx * step - worldShift;
      if (sLocal < sMin || sLocal > sMax) continue;
      const pt = sampleRoadAt(road, sLocal, cum);
      const nx = -Math.sin(pt.a), ny = Math.cos(pt.a);
      for (const side of [-1, 1]) {
        const [px, py] = screen([pt.x + nx * 4.85 * side, pt.y + ny * 4.85 * side]);
        if (!Number.isFinite(px + py)) continue;
        c.fillStyle = '#9aa8b3';
        c.beginPath(); c.arc(px, py, Math.max(1.8, 0.22 * scale), 0, Math.PI * 2); c.fill();
        c.fillStyle = '#ffffff';
        c.beginPath(); c.arc(px, py, Math.max(1.0, 0.11 * scale), 0, Math.PI * 2); c.fill();
      }
    }

    // Trees, shrubs, and soft ground patches scrolling along both sides (±7.4 m to ±18 m)
    const treeStep = 18;
    const tFirst = Math.floor((sMin + worldShift) / treeStep) - 1;
    const tLast = Math.ceil((sMax + worldShift) / treeStep) + 1;
    const greens = ['#a6c1a5', '#95b496', '#b5ccb2', '#8cad90'];
    for (let idx = tFirst; idx <= tLast; idx++) {
      const sBase = idx * treeStep - worldShift;
      for (const side of [-1, 1]) {
        const h1 = hash(idx * 3.1 + side * 17.3);
        const h2 = hash(idx * 7.7 + side * 29.1);
        const sLocal = sBase + (h1 - 0.5) * 9;
        if (sLocal < sMin - 10 || sLocal > sMax + 10) continue;
        const lat = (7.4 + h2 * 10.5) * side;
        const pt = sampleRoadAt(road, sLocal, cum);
        const nx = -Math.sin(pt.a), ny = Math.cos(pt.a);
        const [tx, ty] = screen([pt.x + nx * lat, pt.y + ny * lat]);
        if (!Number.isFinite(tx + ty)) continue;
        const r = Math.max(5, (1.35 + h1 * 1.45) * scale);
        // Soft ground shadow
        c.fillStyle = 'rgba(72, 102, 78, 0.12)';
        c.beginPath(); c.arc(tx + r * 0.18, ty + r * 0.22, r * 1.02, 0, Math.PI * 2); c.fill();
        // Canopy
        c.fillStyle = greens[Math.abs(idx + (side > 0 ? 1 : 0)) % greens.length];
        c.beginPath(); c.arc(tx, ty, r, 0, Math.PI * 2); c.fill();
        // Highlight crown
        c.fillStyle = 'rgba(235, 245, 232, 0.35)';
        c.beginPath(); c.arc(tx - r * 0.22, ty - r * 0.22, r * 0.52, 0, Math.PI * 2); c.fill();
      }
    }
    c.restore();
  }

  function car(c, p, origin, screen, scale, name, label = true) {
    const local = DRData.localPoint(origin, p), [x, y] = screen(local), angle = -(p[2] - origin[2]);
    if (!Number.isFinite(x + y + angle) || x < -80 || x > c.canvas.width + 80) return;
    c.save(); c.translate(x, y); c.rotate(angle);
    const length = 4.2 * scale, width = 1.75 * scale, ref = name === 'Reference';
    c.fillStyle = ref ? '#f8fafc' : color(name); c.globalAlpha = ref ? 1 : 0.25;
    c.beginPath(); c.roundRect(-length * 0.5, -width * 0.5, length, width, 3); c.fill();
    c.globalAlpha = 1; c.strokeStyle = color(name); c.lineWidth = ref ? 1.2 : 1.9;
    c.setLineDash(ref ? [] : [4, 2]); c.stroke(); c.setLineDash([]);
    c.fillStyle = ref ? '#1e3548' : color(name); c.globalAlpha = 0.85;
    c.fillRect(length * 0.08, -width * 0.37, length * 0.18, width * 0.74);
    c.fillRect(-length * 0.25, -width * 0.36, length * 0.13, width * 0.72);
    c.fillStyle = '#fff9d0'; c.globalAlpha = 1;
    c.fillRect(length * 0.46, -width * 0.39, 2, width * 0.17);
    c.fillRect(length * 0.46, width * 0.22, 2, width * 0.17);
    c.fillStyle = '#f28178';
    c.fillRect(-length * 0.5, -width * 0.4, 2, width * 0.18);
    c.fillRect(-length * 0.5, width * 0.22, 2, width * 0.18);
    c.restore();
    if (label) {
      const labelY = name === 'Reference' ? y + width * 0.7 + 14 : y - width * 0.65 - ({ B: 8, C1: 24, Gate: 40, G2: 40 }[name] || 8);
      c.save(); c.font = '600 11px system-ui'; c.textAlign = 'center';
      c.fillStyle = M[name]?.ink || color(name);
      c.strokeStyle = 'rgba(255, 255, 255, 0.92)'; c.lineWidth = 4;
      c.strokeText(M[name]?.short || name, x, labelY);
      c.fillText(M[name]?.short || name, x, labelY);
      c.restore();
    }
  }

  function draw(canvas, scenario, frame, poses, visible, mode, range, showReference = true, hudCollapsed = false) {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(280, box.width), h = Math.max(200, box.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const c = canvas.getContext('2d');
    c.setTransform(dpr, 0, 0, dpr, 0, 0);
    c.clearRect(0, 0, w, h);

    // Bright sunlit sage terrain outside the road
    c.fillStyle = '#e6efe7';
    c.fillRect(0, 0, w, h);

    const scale = Math.min((w - 60) / range, (h - 140) / 20);
    const origin = poses.Reference || [0, 0, 0];
    const ox = w * 0.23;
    const oy = hudCollapsed ? h * 0.48 : h * 0.41;
    const screen = p => [ox + p[0] * scale, oy - p[1] * scale];
    const toDisplay = p => DRData.localPoint(origin, p);

    let road = [];
    if (mode === 'motion') road = scenario.frames.filter(f => f.poses.Reference).map(f => toDisplay(f.poses.Reference));
    else if (frame.lanes.Reference) road = frame.lanes.Reference.points.filter(Boolean).map(p => [p[0], p[1]]);
    if (road.length < 2) road = [[-range, 0], [range * 2, 0]];

    const a = road[0], b = road[1], z = road.at(-1), zz = road.at(-2);
    const angleA = Math.atan2(b[1] - a[1], b[0] - a[0]);
    const angleZ = Math.atan2(z[1] - zz[1], z[0] - zz[0]);
    const coreRoad = road;
    road = [
      [a[0] - 100 * Math.cos(angleA), a[1] - 100 * Math.sin(angleA)],
      ...road,
      [z[0] + 100 * Math.cos(angleZ), z[1] + 100 * Math.sin(angleZ)]
    ];

    function offset(points, amount) {
      return points.map((p, i) => {
        const prev = points[Math.max(0, i - 1)], next = points[Math.min(points.length - 1, i + 1)];
        const ang = Math.atan2(next[1] - prev[1], next[0] - prev[0]);
        return [p[0] - Math.sin(ang) * amount, p[1] + Math.cos(ang) * amount];
      });
    }

    // World displacement for smooth scrolling roadside scenery
    const refPose = poses.Reference || [0, 0, 0];
    const worldShift = mode === 'motion'
      ? Math.hypot(refPose[0], refPose[1])
      : Math.max(0, (frame.t - scenario.time_start_s) * 14);

    // Subtle verge strip & roadside scenery (trees, shrubs, posts)
    path(c, road, screen, { stroke: '#dce7dd', width: 13.6 * scale });
    drawScenery(c, coreRoad, screen, scale, worldShift, range);

    // Paved roadside shoulders (±3.6 m to ±5.0 m) + asphalt road (7.2 m)
    path(c, road, screen, { stroke: '#ccd5dc', width: 10.0 * scale });
    path(c, offset(road, 5.0), screen, { stroke: '#b6c2cc', width: 1.4 });
    path(c, offset(road, -5.0), screen, { stroke: '#b6c2cc', width: 1.4 });
    path(c, road, screen, { stroke: '#37414b', width: 7.2 * scale });

    // Road edge lines & dashed lane dividers
    path(c, offset(road, 3.6), screen, { stroke: '#f0f4f7', width: 1.6, alpha: 0.88 });
    path(c, offset(road, -3.6), screen, { stroke: '#f0f4f7', width: 1.6, alpha: 0.88 });
    path(c, offset(road, 1.8), screen, { stroke: '#e9eef2', width: 1.6, dash: [16, 13], alpha: 0.68 });
    path(c, offset(road, -1.8), screen, { stroke: '#e9eef2', width: 1.6, dash: [16, 13], alpha: 0.68 });

    // Lookahead ruler: physical metres, uniform scaling
    const rulerTop = Math.max(70, oy - 7.5 * scale);
    const rulerBot = Math.min(h - (hudCollapsed ? 80 : 235), oy + 7.5 * scale);
    c.font = '10px system-ui'; c.textAlign = 'center'; c.fillStyle = '#4e6577';
    for (const x of [0, 5, 10, 20, 30]) {
      const [xx] = screen([x, 0]);
      if (!Number.isFinite(xx) || xx > w - 24) continue;
      c.strokeStyle = 'rgba(42, 68, 88, 0.16)'; c.lineWidth = 1; c.setLineDash([3, 5]);
      c.beginPath(); c.moveTo(xx, rulerTop); c.lineTo(xx, rulerBot); c.stroke(); c.setLineDash([]);
      c.fillText(x + ' m', xx, rulerBot + 13);
    }

    if (mode === 'motion') {
      const bySource = new Map();
      for (const m of visible) if (poses[m] && M[m].pose_source) {
        const source = M[m].pose_source;
        if (!bySource.has(source) || m === source) bySource.set(source, m);
      }
      const motionMethods = [...bySource.values()];
      const methods = [...(showReference ? ['Reference'] : []), ...motionMethods];
      for (const m of methods) {
        const past = scenario.frames.filter(f => f.t <= frame.t + 1e-10).map(f => f.poses[m] ? toDisplay(f.poses[m]) : null);
        path(c, past, screen, { stroke: color(m), width: m === 'Reference' ? 1.8 : 2.4, dash: m === 'B' || m === 'Reference' ? [6, 5] : [], alpha: 0.88 });
      }
      for (const m of visible) if (poses[m] && frame.lanes[m]) {
        const points = frame.lanes[m].points.map(p => p ? toDisplay(DRData.worldPoint(poses[m], p)) : null);
        path(c, points, screen, { stroke: color(m), width: 1.8, alpha: 0.45 });
      }
      for (const m of motionMethods) car(c, poses[m], origin, screen, scale, m);
      if (showReference) car(c, origin, origin, screen, scale, 'Reference');
    } else {
      for (const m of [...(showReference ? ['Reference'] : []), ...visible]) {
        const lane = frame.lanes[m]; if (!lane) continue;
        path(c, lane.points, screen, { stroke: color(m), width: m === 'Reference' ? 2 : 2.8, dash: m === 'Reference' || m === 'B' ? [6, 5] : [], alpha: m === 'Reference' ? 0.92 : 1 });
        for (let k = 0; k < lane.points.length; k++) {
          const p = lane.points[k]; if (!p) continue;
          const [x, y] = screen(p);
          if (!Number.isFinite(x + y)) continue;
          c.beginPath(); c.arc(x, y, k < 2 ? 4 : 3, 0, Math.PI * 2); c.fillStyle = color(m); c.fill();
        }
      }
      car(c, [0, 0, 0], [0, 0, 0], screen, scale, 'Reference', false);
      const [cx, cy] = screen([0, 0]);
      if (Number.isFinite(cx + cy)) {
        c.font = '10px system-ui'; c.textAlign = 'center'; c.fillStyle = '#e5eef4';
        c.fillText('Query origin', cx, cy + scale * 1.1 + 14);
      }
      const supported = visible.some(m => frame.lanes[m]?.points.some(Boolean));
      if (!supported) {
        c.textAlign = 'center'; c.fillStyle = '#f1f6fa'; c.font = '600 16px system-ui';
        c.fillText('No supported lane at this timestamp', w * 0.56, oy - 6);
        c.font = '11.5px system-ui'; c.fillStyle = '#c4d4e0';
        c.fillText('Invalid points are not extrapolated', w * 0.56, oy + 16);
      }
      if (frame.c2?.near_pair_valid && visible.includes('Gate') && visible.includes('C2') && w > 450) {
        const ix = w - 192, iy = Math.max(76, oy - 52), iw = 174, ih = 100;
        c.fillStyle = 'rgba(255, 255, 255, 0.88)'; c.strokeStyle = 'rgba(24, 50, 72, 0.2)'; c.lineWidth = 1;
        c.beginPath(); c.roundRect(ix, iy, iw, ih, 8); c.fill(); c.stroke();
        c.font = '600 10px system-ui'; c.textAlign = 'left'; c.fillStyle = '#183248';
        c.fillText('Near pair · x = 0–1 m', ix + 10, iy + 16);
        const values = ['Gate', 'C2'].flatMap(m => frame.lanes[m].points.slice(0, 2).map(p => p[1]));
        const lo = Math.min(...values) - 0.03, hi = Math.max(...values) + 0.03;
        const mini = p => [ix + 24 + p[0] * 125, iy + 68 - (p[1] - lo) / Math.max(0.08, hi - lo) * 38];
        for (const m of ['Gate', 'C2']) {
          path(c, frame.lanes[m].points.slice(0, 2), mini, { stroke: M[m]?.ink || color(m), width: 2 });
          for (const p of frame.lanes[m].points.slice(0, 2)) {
            const [x, y] = mini(p);
            if (!Number.isFinite(x + y)) continue;
            c.fillStyle = M[m]?.ink || color(m); c.beginPath(); c.arc(x, y, 3, 0, Math.PI * 2); c.fill();
          }
        }
        c.font = '9px system-ui'; c.fillStyle = '#586e80';
        c.fillText('Lateral magnification · same slope', ix + 10, iy + 90);
      }
    }
    return { width: w, height: h, scale };
  }

  return { draw };
})();
