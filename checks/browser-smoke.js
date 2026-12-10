/* Real browser interactions. Loaded only by the generated check page. */
'use strict';
(async () => {
  const errors = window.__drEarlyErrors || [];
  const capture = error => errors.push(String(error?.message || error));
  window.addEventListener('error', e => capture(e.error || e.message));
  window.addEventListener('unhandledrejection', e => capture(e.reason));
  const originalError = console.error; console.error = (...args) => { capture(args.join(' ')); originalError.apply(console, args); };
  const wait = ms => new Promise(resolve => setTimeout(resolve, ms));
  const check = (condition, message) => { if (!condition) throw new Error(message); };
  const $ = id => document.getElementById(id);
  const checks = [];
  const result = { status: 'RUNNING', nativeBrowserRendering: true, transport: 'Chromium CLI with actual DOM events', animationClock: 'Deterministic 16 ms timers in check page only; native rAF cadence not measured', consoleErrors: errors };
  function finish() {
    const pre = document.createElement('pre'); pre.id = 'browser-check-results'; pre.hidden = true; pre.textContent = JSON.stringify(result); document.body.appendChild(pre);
    document.documentElement.dataset.browserCheck = result.status;
  }
  try {
    await wait(90); check(Boolean(window.DRWorkbench), 'Workbench was not initialized');
    for (let i = 0; i < DEMO_DATA.scenarios.length; i++) {
      document.querySelector('[data-case="' + i + '"]').click(); await wait(25);
      check(DRWorkbench.scenario.id === DEMO_DATA.scenarios[i].id, 'Case selection failed');
      for (const t of [0,.7,3.8,4.4]) { DRWorkbench.seek(t); await wait(25); check($('case-title').textContent === DRWorkbench.scenario.title, 'Metadata mismatch'); }
      $('reset').click(); await wait(20); const begin = DRWorkbench.state.index;
      $('step-forward').click(); await wait(25); check(DRWorkbench.state.index === begin + 1, 'Step-forward mismatch');
      $('step-back').click(); await wait(25); check(DRWorkbench.state.index === begin, 'Step-back mismatch');
      $('rate').value = '2'; $('rate').dispatchEvent(new Event('change')); $('play').click(); await wait(130);
      check(DRWorkbench.state.playing && DRWorkbench.state.time > DRWorkbench.scenario.time_start_s, 'Playback clock did not advance');
      $('play').click(); check(!DRWorkbench.state.playing, 'Pause failed');
      const before = $('scene').toDataURL(); DRWorkbench.seek(2); await wait(25); const after = $('scene').toDataURL();
      check(before !== after || !DRWorkbench.scenario.has_motion, 'Motion canvas did not change');
      checks.push({ scenario: DRWorkbench.scenario.id, playback: true, seek: true, sampleStep: true });
    }
    DRWorkbench.selectCase(0); DRWorkbench.seek(2); await wait(40);
    check($('camera-badge').dataset.phase === 'dropout', 'Dropout badge mismatch');
    DRWorkbench.seek(4.5); await wait(40); check($('camera-badge').dataset.phase === 'waiting', 'Scheduled return incorrectly implies accepted camera');
    document.querySelectorAll('[data-method]').forEach(input => input.click()); await wait(30);
    check(DRWorkbench.state.visible.length === 3 && !DRWorkbench.state.reference, 'Layer toggles mismatch');
    $('default-layers').click(); await wait(30); check(DRWorkbench.state.visible.length === 2 && DRWorkbench.state.reference, 'Layer reset failed');
    DRWorkbench.selectCase(2); DRWorkbench.seek(.7); await wait(40);
    check(DRWorkbench.state.mode === 'lane' && $('c2-state').textContent.includes('Δheading'), 'C2 near-pair telemetry missing');
    $('view-motion').click(); check(DRWorkbench.state.mode === 'motion', 'Motion switch failed');
    $('view-lane').click(); check(DRWorkbench.state.mode === 'lane', 'Lane switch failed');
    for (const name of ['help','evidence','source']) { $(name + '-open').click(); check($('info-dialog').open, name + ' dialog did not open'); $('dialog-close').click(); check(!$('info-dialog').open, 'Dialog close failed'); }
    DRWorkbench.selectCase(3); DRWorkbench.seek(5.05); await wait(40); check($('support-count').textContent.includes('0 / 6'), 'Missing support case not preserved');
    DRWorkbench.selectCase(0); DRWorkbench.seek(2); $('rate').value='1'; $('rate').dispatchEvent(new Event('change')); await wait(40);
    const bodyText = document.body.innerText; check(!bodyText.includes('NaN') && !bodyText.includes('undefined'), 'Invalid visible numeric output');
    check(document.documentElement.scrollWidth <= innerWidth + 1, 'Horizontal page overflow');
    if(innerWidth >= 1250) check(document.documentElement.scrollHeight <= innerHeight + 1, 'Desktop does not fit one screen');
    Object.assign(result, {status:'PASS',checks,scenarioCount:checks.length,viewModes:true,layerControls:true,cameraPhases:true,missingSupport:true,dialogs:true,viewport:[innerWidth,innerHeight],scrollSize:[document.documentElement.scrollWidth,document.documentElement.scrollHeight],fileProtocol:location.protocol==='file:'});
    check(errors.length === 0,'Console or runtime error');
  } catch(error) { result.status='FAIL'; result.error=String(error.stack || error); }
  finish();
})();
