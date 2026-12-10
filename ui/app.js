'use strict';
(() => {
  const D = DRData.bundle, $ = id => document.getElementById(id), M = D.methods;
  const esc = t => String(t).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const num = (v, n = 3) => Number.isFinite(v) ? v.toFixed(n) : '—';
  const stamp = t => (t >= 0 ? '+' : '−') + Math.abs(t).toFixed(2) + ' s';
  const state = {
    caseIndex: 0, index: 0, time: 0, playing: false, rate: 1, loop: false,
    mode: 'motion', range: 62, visible: new Set(), reference: true, last: null, hudCollapsed: false
  };
  let raf = 0, drawCount = 0, dirty = true, uiSample = -1, frameDurations = [];
  const scenario = () => D.scenarios[state.caseIndex];
  const methods = () => scenario().methods.filter(m => state.visible.has(m));
  const sceneMethods = () => methods();

  function closeDrawers() {
    for (const [btnId, drawerId] of [['cases-toggle', 'cases-drawer'], ['layers-toggle', 'layers-drawer']]) {
      $(drawerId).hidden = true;
      $(btnId).setAttribute('aria-expanded', 'false');
    }
  }

  function toggleDrawer(btnId, drawerId) {
    const drawer = $(drawerId);
    const opening = drawer.hidden;
    closeDrawers();
    drawer.hidden = !opening;
    $(btnId).setAttribute('aria-expanded', String(opening));
  }

  function toggleHud(force) {
    state.hudCollapsed = typeof force === 'boolean' ? force : !state.hudCollapsed;
    $('hud-panels').hidden = state.hudCollapsed;
    $('hud-toggle').setAttribute('aria-expanded', String(!state.hudCollapsed));
    $('hud-toggle-text').textContent = state.hudCollapsed ? 'Show panels' : 'Hide panels';
    $('hud-toggle-icon').textContent = state.hudCollapsed ? '▴' : '▾';
    dirty = true;
    uiSample = -1;
  }

  function stop() {
    state.playing = false; state.last = null;
    $('play-text').textContent = 'Play'; $('play-icon').textContent = '▶';
    $('play').setAttribute('aria-label', 'Play recorded case');
  }

  function play() {
    if (state.playing) { stop(); return; }
    const s = scenario(); if (state.time >= s.time_end_s - 0.001) seek(s.time_start_s);
    state.playing = true; state.last = null;
    $('play-text').textContent = 'Pause'; $('play-icon').textContent = 'Ⅱ';
    $('play').setAttribute('aria-label', 'Pause recorded case');
  }

  function seek(t) {
    const s = scenario();
    state.time = Math.max(s.time_start_s, Math.min(s.time_end_s, Number(t)));
    state.index = DRData.indexAt(s.frames, state.time);
    dirty = true;
  }

  function step(delta) {
    stop();
    const s = scenario();
    const i = Math.max(0, Math.min(s.frames.length - 1, state.index + delta));
    seek(s.frames[i].t);
  }

  function setMode(mode) {
    if (!DRData.supports(scenario(), mode)) return;
    state.mode = mode; updateMode(); dirty = true; uiSample = -1;
  }

  function updateMode() {
    for (const mode of ['motion', 'lane']) {
      const b = $('view-' + mode);
      b.disabled = !DRData.supports(scenario(), mode);
      b.setAttribute('aria-pressed', String(state.mode === mode));
    }
    drawEndpoint();
  }

  function selectCase(index) {
    stop(); state.caseIndex = index; const s = scenario();
    state.visible = new Set(s.default_visible); state.reference = true;
    state.mode = s.default_view; state.range = 62;
    $('case-list').querySelectorAll('button').forEach((b, i) => b.setAttribute('aria-pressed', String(i === index)));
    $('active-case-num').textContent = String(index + 1);
    $('active-case-title').textContent = s.title;
    $('case-title').textContent = s.title;
    $('case-story').textContent = s.story;
    $('case-scope').textContent = s.dataset + ' · ' + s.category + ' · ' + s.split;
    renderLayers(); renderMetricRows(); updateMode();
    $('timeline').min = s.time_start_s; $('timeline').max = s.time_end_s;
    const span = s.time_end_s - s.time_start_s;
    $('dropout-band').style.left = ((s.dropout.start_s - s.time_start_s) / span * 100) + '%';
    $('dropout-band').style.width = ((s.dropout.end_s - s.dropout.start_s) / span * 100) + '%';
    $('start-label').textContent = num(s.time_start_s, 1) + ' s';
    $('dropout-label').textContent = 'Dropout 0–' + s.dropout.end_s.toFixed(0) + ' s';
    $('end-label').textContent = '+' + s.time_end_s.toFixed(1) + ' s';
    seek(s.initial_time_s); uiSample = -1;
    try { const url = new URL(location.href); url.searchParams.set('case', s.id); history.replaceState(null, '', url); } catch (_) {}
  }

  function renderLayers() {
    const s = scenario();
    $('layers').innerHTML = ['Reference', ...s.methods].map(m =>
      `<label class="layer" style="--method:${M[m].ink}"><input type="checkbox" data-method="${m}" ${m === 'Reference' || state.visible.has(m) ? 'checked' : ''}><i class="swatch"></i><span class="method-text">${esc(M[m].label)}</span><span class="layer-role">${m === 'Reference' ? 'ref' : M[m].pose_source !== m ? 'lane' : 'motion'}</span></label>`
    ).join('');
    $('layers').querySelectorAll('input').forEach(input => input.addEventListener('change', () => {
      const m = input.dataset.method;
      if (m === 'Reference') state.reference = input.checked;
      else if (input.checked) state.visible.add(m);
      else state.visible.delete(m);
      dirty = true; uiSample = -1; drawEndpoint();
    }));
  }

  function renderMetricRows() {
    $('metrics-body').innerHTML = scenario().methods.map(m =>
      `<tr id="row-${m}" style="--method:${M[m].ink}"><td><i class="metric-key"></i>${esc(M[m].short)}</td><td id="metric-${m}-position">—</td><td id="metric-${m}-yaw">—</td><td id="metric-${m}-lane">—</td></tr>`
    ).join('');
    $('alpha-bars').innerHTML = ['Forward', 'Lateral', 'Yaw'].map((n, i) =>
      `<div class="alpha-row" id="alpha-row-${i}"><span>α ${n.toLowerCase()}</span><div class="alpha-track"><div id="alpha-fill-${i}" class="alpha-fill" role="progressbar" aria-label="${n} residual gain" aria-valuemin="0" aria-valuemax="1"></div></div><span class="alpha-value" id="alpha-value-${i}">—</span></div>`
    ).join('');
  }

  function drawEndpoint() {
    const s = scenario(), ms = methods(), values = {};
    if (state.mode === 'motion') {
      for (const m of ms) values[m] = s.endpoint[m]?.position_error_m ?? null;
      $('endpoint-title').textContent = 'Endpoint @ ' + s.dropout.end_s.toFixed(0) + ' s';
      $('endpoint-unit').textContent = 'Position · m';
    } else {
      for (const m of ms) values[m] = s.lane_summary?.[m]?.mae_m ?? null;
      $('endpoint-title').textContent = 'Clip lane MAE';
      $('endpoint-unit').textContent = 'Paired 5/10 m · m';
    }
    const max = Math.max(0.001, ...Object.values(values).filter(Number.isFinite));
    $('endpoint-bars').innerHTML = ms.map(m =>
      `<div class="result-row" style="--method:${M[m].ink}"><span>${esc(M[m].short)}</span><div class="result-track"><div class="result-fill" style="width:${Number.isFinite(values[m]) ? values[m] / max * 100 : 0}%"></div></div><span class="result-number">${num(values[m])}</span></div>`
    ).join('') || '<p class="empty-state">Select a method.</p>';
  }

  function telemetry() {
    const s = scenario(), f = s.frames[state.index], ms = methods(), phase = DRData.phase(s, f);
    for (const m of s.methods) {
      $('row-' + m).hidden = !state.visible.has(m);
      const metric = f.metrics[m] || {};
      $('metric-' + m + '-position').textContent = num(metric.position_error_m);
      $('metric-' + m + '-yaw').textContent = num(metric.ego_heading_error_deg, 2);
      $('metric-' + m + '-lane').textContent = num(metric.lane_mae_5_10m);
    }
    $('camera-badge').dataset.phase = phase.key;
    $('camera-title').textContent = phase.title;
    $('camera-detail').textContent = phase.detail;

    const gate = f.gate;
    for (let i = 0; i < 3; i++) {
      const v = gate?.alphas[i];
      $('alpha-row-' + i).dataset.unavailable = String(!Number.isFinite(v));
      $('alpha-fill-' + i).style.width = (Number.isFinite(v) ? v * 100 : 0) + '%';
      $('alpha-value-' + i).textContent = num(v, 2);
      if (Number.isFinite(v)) $('alpha-fill-' + i).setAttribute('aria-valuenow', v.toFixed(5));
      else $('alpha-fill-' + i).removeAttribute('aria-valuenow');
    }
    $('gate-state').textContent = !gate ? 'No Gate trace' : gate.reason === 'adaptive' ? 'Adaptive' : gate.reason === 'original_c1' ? 'Original C1' : 'Physics step';

    const selected = ms.includes('C2') ? 'C2' : ms.includes('C2_original') ? 'C2_original' : ms.find(m => f.lanes[m]);
    const lane = selected ? f.lanes[selected] : null;
    const count = lane?.support_mask.filter(Boolean).length;
    $('support-count').textContent = Number.isFinite(count) ? M[selected].short + ' ' + count + '/6' : 'No lane';
    $('support-grid').innerHTML = D.grid.map((x, i) =>
      `<span class="support-cell ${lane?.support_mask[i] ? 'valid' : f.lanes.Reference?.support_mask[i] ? 'ref-only' : ''}" title="${x} m">${x}m</span>`
    ).join('');
    if (f.c2) {
      const near = f.c2.near_pair_valid;
      $('c2-state').innerHTML = '<strong>' + (f.c2.active ? 'C2 active' : 'C2 inactive') + '</strong> · ' +
        (near ? 'Δheading: ' + num(f.c2.near_heading_change_deg, 4) + '°' : 'Near-pair unavailable') +
        (f.c2.support_mask[2] ? ' · 5m shift: ' + num(f.c2.delta[2]) + ' m' : '');
    } else {
      $('c2-state').textContent = s.has_lane ? 'Missing support stays invalid.' : 'Motion-only case (no lane geometry).';
    }

    $('scene-legend').innerHTML = [...(state.reference ? ['Reference'] : []), ...ms].map(m =>
      `<span><i style="background:${M[m].ink || M[m].color}"></i>${esc(M[m].short)}</span>`
    ).join('');
    $('step-back').disabled = state.index === 0;
    $('step-forward').disabled = state.index === s.frames.length - 1;

    if (!state.hudCollapsed) {
      DRCharts.draw($('position-chart'), s, state.index, ms, 'position_error_m', state.time);
      DRCharts.draw($('lane-chart'), s, state.index, ms, 'lane_mae_5_10m', state.time);
      $('position-current').textContent = ms.length ? ms.map(m => M[m].short).join(' / ') : '';
    }
  }

  function draw() {
    const s = scenario(), f = s.frames[state.index], poses = DRData.visualPoses(s, state.index, state.time);
    DRScene.draw($('scene'), s, f, poses, sceneMethods(), state.mode, state.range, state.reference, state.hudCollapsed);
    $('timeline').value = state.time; $('clock').textContent = stamp(state.time);
    if (uiSample !== state.index || dirty) { telemetry(); uiSample = state.index; }
    else if (!state.hudCollapsed) {
      DRCharts.draw($('position-chart'), s, state.index, methods(), 'position_error_m', state.time);
      DRCharts.draw($('lane-chart'), s, state.index, methods(), 'lane_mae_5_10m', state.time);
    }
    drawCount++; dirty = false;
  }

  function tick(now) {
    const begin = performance.now();
    if (state.playing) {
      if (state.last !== null) state.time += Math.min(0.12, (now - state.last) / 1000) * state.rate;
      state.last = now; const s = scenario();
      if (state.time >= s.time_end_s) { if (state.loop) state.time = s.time_start_s; else { state.time = s.time_end_s; stop(); } }
      state.index = DRData.indexAt(s.frames, state.time); draw();
    } else if (dirty) draw();
    const elapsed = performance.now() - begin;
    if (elapsed > 0.05) { frameDurations.push(elapsed); if (frameDurations.length > 600) frameDurations.shift(); }
    raf = requestAnimationFrame(tick);
  }

  function openDialog(title, body) { $('dialog-title').textContent = title; $('dialog-body').innerHTML = body; $('info-dialog').showModal(); }
  function help() {
    openDialog('Viewing guide', `
      <h3>Read the scene</h3><p><b>Motion</b> follows the fused reference pose. Colored ghost cars show position estimates. <b>Lane</b> overlays recorded centerlines at common lookahead coordinates (0–30 m).</p>
      <h3>Camera and timing</h3><p>The orange band is the scheduled camera interruption. Camera availability after the band does not imply an accepted observation.</p>
      <h3>Gate and C2</h3><p>The Gate scales the frozen C1 residual (α forward, lateral, yaw). C2 adjusts lane geometry while sharing its upstream pose and preserving the 0–1 m near-pair slope.</p>
      <h3>Keyboard</h3><p>Space: play / pause · ← / →: step sample · R: reset · H: hide/show panels · F: fullscreen.</p>`);
  }
  function evidence() {
    const e = D.study_results, reduction = (a, b) => ((1 - b / a) * 100).toFixed(1) + '%';
    openDialog('Study results and evidence scope', `<p>Selected replay cases illustrate these corresponding research experiments.</p><table><thead><tr><th>Comparison</th><th>Recorded result</th><th>Scope</th></tr></thead><tbody>
      <tr><td>B → C1</td><td>${num(e.motion.B)} → ${num(e.motion.C1)} m<br>${reduction(e.motion.B, e.motion.C1)} lower</td><td>${esc(e.motion.scope)}</td></tr>
      <tr><td>C1 → Gate</td><td>${num(e.gate.before)} → ${num(e.gate.after)} m<br>${reduction(e.gate.before, e.gate.after)} lower</td><td>${esc(e.gate.scope)}</td></tr>
      <tr><td>C1 → C2-v2</td><td>${num(e.lane.before)} → ${num(e.lane.after)} m<br>${reduction(e.lane.before, e.lane.after)} lower</td><td>${esc(e.lane.scope)}</td></tr>
      <tr><td>Gate + C2</td><td>${num(e.combined.value)} m</td><td>${esc(e.combined.scope)}</td></tr>
      <tr><td>Ford B → G2 head</td><td>${num(e.ford.B.mean_endpoint_m)} → ${num(e.ford.G2.mean_endpoint_m)} m<br>Yaw: ${num(e.ford.B.heading_endpoint_deg)} → ${num(e.ford.G2.heading_endpoint_deg)}°</td><td>One-log confirmation · 52 windows</td></tr>
      <tr><td>RAV4 → Civic</td><td>${num(e.cross.rav4_to_civic[0])} → ${num(e.cross.rav4_to_civic[1])} m</td><td>Frozen transfer · balanced mean</td></tr>
      <tr><td>Civic → RAV4</td><td>${num(e.cross.civic_to_rav4[0])} → ${num(e.cross.civic_to_rav4[1])} m</td><td>Frozen transfer · balanced mean</td></tr></tbody></table>
      <p>Total neural parameters: ${e.parameters.toLocaleString('en-US')}. No live training or inference runs in the browser.</p>`);
  }
  function sources() {
    const s = scenario();
    openDialog('Case source and interpretation', `<h3>${esc(s.title)}</h3><p>${esc(s.dataset)} · ${esc(s.split)}<br>${esc(s.source_case_id)}</p><p>${esc(s.selection)}</p><h3>Reference &amp; Coordinates</h3><p>${esc(s.reference_quality)}</p><p>${esc(s.motion_frame)}<br>${esc(s.lane_frame)}</p><h3>Source artifacts</h3>${s.sources.map(p => `<p class="source-path">${esc(p)}</p>`).join('')}`);
  }
  async function fullscreen() {
    try { if (document.fullscreenElement) await document.exitFullscreen(); else await document.documentElement.requestFullscreen(); }
    catch (_) { document.body.classList.toggle('is-presenting'); }
    dirty = true;
  }

  $('case-list').innerHTML = D.scenarios.map((s, i) =>
    `<button class="case-button" data-case="${i}" aria-pressed="false"><span class="case-number">${i + 1}</span><strong>${esc(s.title)}</strong><small>${esc(s.dataset)} · ${esc(s.category)}</small></button>`
  ).join('');
  $('case-count').textContent = D.scenarios.length;
  $('case-list').querySelectorAll('button').forEach(b => b.addEventListener('click', () => {
    selectCase(Number(b.dataset.case));
    closeDrawers();
  }));

  $('cases-toggle').addEventListener('click', e => { e.stopPropagation(); toggleDrawer('cases-toggle', 'cases-drawer'); });
  $('layers-toggle').addEventListener('click', e => { e.stopPropagation(); toggleDrawer('layers-toggle', 'layers-drawer'); });
  document.addEventListener('click', e => {
    if (!e.target.closest('.popover-anchor')) closeDrawers();
  });

  $('hud-toggle').addEventListener('click', () => toggleHud());
  $('play').addEventListener('click', play);
  $('reset').addEventListener('click', () => { stop(); seek(scenario().time_start_s); });
  $('step-back').addEventListener('click', () => step(-1));
  $('step-forward').addEventListener('click', () => step(1));
  $('timeline').addEventListener('input', e => { stop(); seek(e.target.value); });
  $('rate').addEventListener('change', e => { state.rate = Number(e.target.value); state.last = null; });
  $('loop').addEventListener('click', () => { state.loop = !state.loop; $('loop').setAttribute('aria-pressed', String(state.loop)); });
  $('view-motion').addEventListener('click', () => setMode('motion'));
  $('view-lane').addEventListener('click', () => setMode('lane'));
  $('default-layers').addEventListener('click', () => { state.visible = new Set(scenario().default_visible); state.reference = true; renderLayers(); drawEndpoint(); dirty = true; });
  $('zoom-in').addEventListener('click', () => { state.range = Math.max(35, state.range - 10); dirty = true; });
  $('zoom-out').addEventListener('click', () => { state.range = Math.min(95, state.range + 10); dirty = true; });
  $('help-open').addEventListener('click', help);
  $('evidence-open').addEventListener('click', evidence);
  $('source-open').addEventListener('click', () => { closeDrawers(); sources(); });
  $('dialog-close').addEventListener('click', () => $('info-dialog').close());
  $('info-dialog').addEventListener('click', e => {
    if (e.target === $('info-dialog')) {
      const r = e.target.getBoundingClientRect();
      if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) e.target.close();
    }
  });
  $('present').addEventListener('click', fullscreen);

  document.addEventListener('keydown', e => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    if ($('info-dialog').open || ['INPUT', 'SELECT', 'TEXTAREA', 'BUTTON'].includes(e.target.tagName)) return;
    if (e.code === 'Space') { e.preventDefault(); play(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); step(-1); }
    else if (e.key === 'ArrowRight') { e.preventDefault(); step(1); }
    else if (e.key.toLowerCase() === 'r') { stop(); seek(scenario().time_start_s); }
    else if (e.key.toLowerCase() === 'h') toggleHud();
    else if (e.key.toLowerCase() === 'f') fullscreen();
  });
  document.addEventListener('visibilitychange', () => { if (document.hidden) stop(); });
  window.addEventListener('resize', () => { dirty = true; });

  const query = new URLSearchParams(location.search).get('case');
  const initial = D.scenarios.findIndex(s => s.id === query);
  selectCase(initial < 0 ? 0 : initial); draw(); raf = requestAnimationFrame(tick);

  window.DRWorkbench = {
    selectCase, seek: t => { stop(); seek(t); }, setMode, play, stop, toggleHud,
    get state() { return { ...state, visible: [...state.visible], drawCount, frameDurations: [...frameDurations] }; },
    redraw: () => { dirty = true; }, get scenario() { return scenario(); }
  };
})();
