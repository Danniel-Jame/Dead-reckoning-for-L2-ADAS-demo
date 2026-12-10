'use strict';
window.DRCharts = (() => {
  function fit(canvas) {
    const box = canvas.getBoundingClientRect(), dpr = Math.min(2, window.devicePixelRatio || 1);
    const w = Math.max(140, box.width), h = Math.max(72, box.height);
    if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
      canvas.width = Math.round(w * dpr); canvas.height = Math.round(h * dpr);
    }
    const ctx = canvas.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, w, h);
    return { ctx, w, h };
  }

  function draw(canvas, s, index, methods, field, time) {
    const { ctx: c, w, h } = fit(canvas), L = 32, R = w - 10, T = 8, B = h - 18;
    const values = methods.flatMap(m => s.frames.map(f => f.metrics[m]?.[field]).filter(Number.isFinite));
    const max = Math.max(0.05, ...values) * 1.12;
    const span = Math.max(1e-6, s.time_end_s - s.time_start_s);
    const x = t => L + (t - s.time_start_s) / span * (R - L);
    const y = v => B - v / max * (B - T);

    c.fillStyle = 'rgba(224, 139, 79, 0.18)';
    c.fillRect(x(s.dropout.start_s), T, x(s.dropout.end_s) - x(s.dropout.start_s), B - T);

    c.font = '9.5px system-ui'; c.textBaseline = 'middle'; c.lineWidth = 1;
    for (let n = 0; n < 3; n++) {
      const value = max * n / 2, yy = y(value);
      c.strokeStyle = 'rgba(24, 50, 72, 0.10)';
      c.beginPath(); c.moveTo(L, yy); c.lineTo(R, yy); c.stroke();
      c.fillStyle = '#586e80'; c.textAlign = 'right';
      c.fillText(value.toFixed(max < 0.2 ? 2 : 1), L - 5, yy);
    }

    c.textAlign = 'center'; c.fillStyle = '#586e80';
    for (let t = Math.ceil(s.time_start_s); t <= s.time_end_s; t++) {
      c.fillText((t > 0 ? '+' : '') + t + 's', x(t), h - 7);
    }

    let has = false;
    c.save();
    c.beginPath(); c.rect(L, T - 2, Math.max(0, x(time) - L), B - T + 4); c.clip();
    for (const m of methods) {
      c.strokeStyle = DRData.bundle.methods[m].ink; c.lineWidth = 1.9;
      c.setLineDash(m === 'B' ? [5, 3] : []);
      c.beginPath(); let open = false;
      for (const f of s.frames) {
        const v = f.metrics[m]?.[field];
        if (!Number.isFinite(v)) { open = false; continue; }
        if (open) c.lineTo(x(f.t), y(v)); else c.moveTo(x(f.t), y(v));
        open = true; has = true;
      }
      c.stroke();
    }
    c.restore();

    c.setLineDash([]); c.strokeStyle = '#183248'; c.lineWidth = 1;
    c.beginPath(); c.moveTo(x(time), T); c.lineTo(x(time), B); c.stroke();
    for (const m of methods) {
      const v = s.frames[index].metrics[m]?.[field];
      if (!Number.isFinite(v)) continue;
      c.fillStyle = DRData.bundle.methods[m].ink;
      c.beginPath(); c.arc(x(s.frames[index].t), y(v), 3, 0, Math.PI * 2); c.fill();
    }
    if (!has) {
      c.fillStyle = '#586e80'; c.textAlign = 'center'; c.font = '10.5px system-ui';
      c.fillText('No scored samples', (L + R) / 2, (T + B) / 2);
    }
    return { max, samples: s.frames.length };
  }

  return { draw, fit };
})();
