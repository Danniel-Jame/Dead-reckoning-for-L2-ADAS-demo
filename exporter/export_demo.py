"""Export an offline DR replay workbench from frozen research artifacts.

No training, raw-log modification or experiment output writes. Gate telemetry is
recomputed with the pinned inference code on saved causal histories. All writes
are restricted to demo/. Run from any working directory using the project venv.
"""
from pathlib import Path
import argparse
import hashlib
import json
import sys
sys.dont_write_bytecode = True
import numpy as np
ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(ROOT))
sys.path.insert(0, str(ROOT / 'src'))
from ego_motion_l2.ml.sensor_mlp import SensorMLP
from ego_motion_l2.ml.kinematic_gate import FrozenKinematicGate, EXTRA_NAMES
from scripts.c1_v2 import train_C1_v2_kinematic_gate as kg
from ego_motion_l2.evaluation.c1_v2_motion import trajectory

GRID = [0, 1, 5, 10, 20, 30]
SOURCES = {}
METHODS = {
    'Reference': dict(label='Reference', short='Reference', color='#ffffff', ink='#536274', description='Fused motion / lane pseudo-reference', pose_source='Reference'),
    'B': dict(label='Physics B', short='B', color='#a5b6c7', ink='#647484', description='Speed / gyro ESKF', pose_source='B'),
    'C1': dict(label='Motion C1', short='C1', color='#64aaff', ink='#2563a9', description='B + learned motion residual', pose_source='C1'),
    'Gate': dict(label='Adaptive Gate', short='Gate', color='#42dfb4', ink='#137a65', description='C1 + kinematic residual gains', pose_source='Gate'),
    'C1_C2': dict(label='C1 + C2', short='C1+C2', color='#e1a9d8', ink='#99548e', description='Original C1 + lane correction', pose_source='C1'),
    'C2': dict(label='Gate + C2', short='Gate+C2', color='#ba9bff', ink='#7751b3', description='Adaptive C1 + C2-v2 geometry', pose_source='Gate'),
    'G2': dict(label='Head-adapted C1', short='G2 head', color='#ffc77b', ink='#a36417', description='Ford: 99 adapted output weights', pose_source='G2'),
    'C2_original': dict(label='C1 + C2-v2', short='C2-v2', color='#ba9bff', ink='#7751b3', description='Original C1 + C2-v2; motion unavailable', pose_source=None),
}


def sha(path):
    return hashlib.sha256(Path(path).read_bytes()).hexdigest()


def source(rel):
    p = ROOT / rel
    SOURCES[rel] = sha(p)
    return p


def read(rel):
    return json.loads(source(rel).read_text())


def arrays(rel):
    with np.load(source(rel), allow_pickle=False) as data:
        return {k: data[k] for k in data.files}


def clean(value):
    if isinstance(value, np.ndarray):
        return clean(value.tolist())
    if isinstance(value, np.generic):
        return clean(value.item())
    if isinstance(value, dict):
        return {str(k): clean(v) for k, v in value.items()}
    if isinstance(value, (list, tuple)):
        return [clean(v) for v in value]
    if isinstance(value, float) and not np.isfinite(value):
        return None
    return value


def hold_index(times, query):
    i = int(np.searchsorted(times, query, side='right') - 1)
    return i if i >= 0 else None


def sample_indices(times, start=-1., stop=5.):
    """Causal sample/hold for display; keep exact available start/end anchors."""
    targets = np.r_[np.arange(start, stop + .0001, .05), 0., 4.]
    ix = np.searchsorted(times, targets, side='right') - 1
    ix = ix[(ix >= 0) & (ix < len(times))]
    return np.unique(np.r_[ix, np.flatnonzero(np.isclose(times, 0., atol=1e-9)),
                              np.flatnonzero(np.isclose(times, 4., atol=1e-9))]).astype(int)


def wrap(a):
    return np.arctan2(np.sin(a), np.cos(a))


def relative(path, origin):
    delta = path[:, :2] - path[origin, :2]
    c, s = np.cos(path[origin, 2]), np.sin(path[origin, 2])
    return np.column_stack((c * delta[:, 0] + s * delta[:, 1],
                            -s * delta[:, 0] + c * delta[:, 1], wrap(path[:, 2] - path[origin, 2])))


def motion_metrics(ref, pose):
    return dict(position_error_m=float(np.linalg.norm(np.asarray(pose[:2]) - ref[:2])),
                ego_heading_error_deg=float(abs(np.degrees(wrap(pose[2] - ref[2])))))


def lane_entry(y, support):
    return dict(points=[[x, float(v)] if valid and np.isfinite(v) else None for x, v, valid in zip(GRID, y, support)],
                support_mask=[bool(v) for v in support])


def lane_metrics(prediction, ref, valid, common):
    use = np.asarray(common[2:4], bool)
    value = None
    if use.all():
        value = float(np.mean(abs(np.asarray(prediction[2:4]) - np.asarray(ref[2:4]))))
    near = bool(valid[0] and valid[1])
    heading = None
    if near:
        heading = float(abs(np.degrees(np.arctan(prediction[1] - prediction[0]) - np.arctan(ref[1] - ref[0]))))
    return dict(lane_mae_5_10m=value, lane_primary_points=int(use.sum()), lane_heading_error_deg=heading)


GATE_ROOT = 'outputs/C1_v2_kinematic_gate/full_20261127'
BASE = SensorMLP.load(source('outputs/C1_model_v1/model.npz'))
BASE_CONFIG = read('config/C1_mlp_v1.json')
assert BASE.sha256 == BASE_CONFIG['c1']['checkpoint_sha256']
P = arrays(GATE_ROOT + '/checkpoints/kin_onpolicy/epoch_008.npz')
GATE_COMMIT = read(GATE_ROOT + '/checkpoints/kin_onpolicy/epoch_008.json')
assert sha(ROOT / GATE_ROOT / 'checkpoints/kin_onpolicy/epoch_008.npz') == GATE_COMMIT['sha256']
GATE_MODEL = FrozenKinematicGate(BASE, 105 + 21 * len(EXTRA_NAMES), parameters={k: P[k] for k in (*BASE.p, 'gw', 'gb', 'ga', 'ab')})
CAL = read(GATE_ROOT + '/feature_calibration.json')
for rel in ['src/ego_motion_l2/ml/kinematic_gate.py', 'src/ego_motion_l2/ml/sensor_mlp.py',
            'scripts/c1_v2/train_C1_v2_kinematic_gate.py', 'src/ego_motion_l2/evaluation/c1_v2_motion.py']:
    source(rel)


def gate_stream(tag, sid):
    z = arrays(f'{GATE_ROOT}/dataset/{tag}.npz')
    runs = [{k.split('__', 1)[1]: v for k, v in z.items() if k.startswith(f'{r}__')}
            for r in range(int(z['nruns']))]
    d = next(d for d in runs if sid in d['ids'])
    x = kg.model_input(d, 'kin_onpolicy', CAL)
    held, alpha = kg.schedule(d, GATE_MODEL, x, 'kin_onpolicy')
    return d, held


def gate_at(d, held, timestamp):
    j = hold_index(d['times'], timestamp)
    if j is None:
        return None
    tick = max(0, int(np.searchsorted(d['ticks'], j, side='right') - 1))
    original_ok = bool(d['event_mask'][j])
    extra_ok = bool(d['event_extra'][j])
    reason = 'adaptive' if original_ok and extra_ok else 'original_c1' if original_ok else 'physical_fallback'
    return dict(alphas=held[j].tolist(), available=extra_ok, original_valid=original_ok, reason=reason,
                decision_relative_s=float((d['times'][d['ticks'][tick]] - timestamp) * 1e-9),
                bounded_rate=d['rates'][tick].tolist(), applied_rate=(d['rates'][tick] * held[j]).tolist(),
                convention='Gain held for the next propagation interval; no rewind of accumulated state')


def base_case(key, title, category, subtitle, story, methods, default, mode, selection):
    return dict(id=key, title=title, category=category, subtitle=subtitle, story=story,
                data_kind='recorded', methods=methods, default_visible=default, default_view=mode,
                dropout=dict(start_s=0., end_s=4.), initial_time_s=.7 if mode == 'lane' else 2.,
                selection=selection, frames=[], sources=[], reference_quality='Fused motion; unreviewed lane pseudo-reference',
                camera=dict(reacquired=None, delay_s=None, status_scope='Scheduled availability only'),
                lane_frame='Estimator-local x forward / y left; common-query comparison in Lane view',
                motion_frame='Dropout-origin local pose; each method rebased at dropout start', yaw_unit='rad', distance_unit='m')


def native_case(key, sid, title, category, subtitle, story, default, mode):
    folder = f'outputs/C1_17case_review/full_run01/{sid}'
    meta = read(folder + '/case.json')
    record = read(folder + '/metadata.json')
    assert sha(ROOT / folder / 'case.json') == record['sha256']['case.json']
    assert sha(ROOT / folder / 'replay.npz') == record['sha256']['replay.npz']
    a = arrays(folder + '/replay.npz')
    tag, scenario = sid.rsplit('_', 1)
    pair_path = f'outputs/C1_gate_C2_transfer/validation_run01/{tag}/metrics.npz'
    pair = arrays(pair_path)
    pair_commit = read(f'outputs/C1_gate_C2_transfer/validation_run01/{tag}/metadata.json')
    assert sha(ROOT / pair_path) == pair_commit['sha256']['metrics.npz']
    frozen_cases = read(f'outputs/C1_gate_C2_transfer/validation_run01/{tag}/scenarios.json')
    frozen_case = next(row for row in frozen_cases if row['scenario_id'] == sid)
    d, held = gate_stream(tag, sid)
    methods = ['B', 'C1', 'Gate', 'C1_C2', 'C2']
    c = base_case(key, title, category, subtitle, story, methods, default, mode,
                  'Post-evaluation illustrative case from the 17-case Gate failure audit; not an estimate of typical frequency.')
    c.update(dataset='comma2k19', split='Development validation', source_case_id=sid,
             sources=[folder + '/case.json', folder + '/replay.npz', pair_path, f'{GATE_ROOT}/dataset/{tag}.npz'])
    # Case summaries use every original scored query, not the display resampling.
    scored = (pair['scenario_index'] == int(scenario)) & pair['dropout']
    common_primary = pair['common_valid'][scored, 2:4]
    c['lane_summary'] = {}
    for j, method in enumerate(methods):
        errors = abs(pair['error_m'][scored, j, 2:4])[common_primary]
        c['lane_summary'][method] = dict(mae_m=None if not len(errors) else float(errors.mean()),
                                        common_points=int(len(errors)))
        expected = frozen_case['lane'][j]['common_mae_m']
        assert expected is None if not len(errors) else abs(float(errors.mean()) - expected) < 2e-6
    qt = (pair['query_ns'] - meta['start_ns']) * 1e-9
    pair_use = pair['scenario_index'] == int(scenario)
    pair_indices = np.flatnonzero(pair_use)
    pq = qt[pair_use]
    t = a['time_s']
    endpoint_index = int(np.argmin(abs(t - 4.)))
    for idx in sample_indices(t):
        at = float(t[idx]);timestamp = int(a['timestamp_ns'][idx])
        pose = {m: a['estimated_pose'][idx, j].tolist() for j, m in enumerate(['B', 'C1', 'Gate', 'C1_C2'])}
        pose['C2'] = pose['Gate'].copy()
        frame = dict(t=at, source_timestamp_ns=str(timestamp), poses=dict(Reference=a['reference_pose'][idx].tolist(), **pose),
                     lanes={}, metrics={}, gate=gate_at(d, held, timestamp), lane_sample_time_s=None, c2=None)
        for m in methods:
            frame['metrics'][m] = motion_metrics(a['reference_pose'][idx], pose[m])
        # The 17-case native stream supplies geometry before and after dropout.
        for j, m in enumerate(['B', 'C1', 'Gate', 'C1_C2']):
            frame['lanes'][m] = lane_entry(a['lane_y'][idx, j], a['lane_support'][idx, j])
        lq = hold_index(a['lane_query_s'], at + 1e-10)
        pi = hold_index(pq, at + 1e-10)
        if lq is not None and at - a['lane_query_s'][lq] <= .075 and pi is not None and at - pq[pi] <= .075:
            native_q = a['lane_query_s'][lq]
            dest = pair_indices[pi]
            if abs(native_q - pq[pi]) < 1e-7:
                y = a['lane_query_y'][lq]
                ref = a['lane_reference_y'][lq]
                rv = a['lane_reference_valid'][lq]
                frame['lane_sample_time_s'] = float(native_q)
                frame['lanes']['Reference'] = lane_entry(ref, rv)
                for j, m in enumerate(['B', 'C1', 'Gate', 'C1_C2']):
                    frame['lanes'][m] = lane_entry(y[j], a['lane_query_support'][lq, j])
                cy = pair['prediction_gate_C2_y_m'][dest]
                frame['lanes']['C2'] = lane_entry(cy, pair['prediction_valid'][dest, 4])
                cm = pair['common_valid'][dest]
                for j, m in enumerate(methods):
                    yy = cy if m == 'C2' else y[j]
                    frame['metrics'][m].update(lane_metrics(yy, ref, pair['valid'][dest, j], cm))
                delta = cy - y[2]
                mask = pair['prediction_valid'][dest, 4]
                near = bool(mask[0] and mask[1])
                frame['c2'] = dict(active=bool(pair['c2_active'][dest]), delta=pair['c2_delta_m'][dest].tolist(),
                                   support_mask=mask.tolist(), near_pair_valid=near,
                                   near_heading_change_deg=None if not near else float(np.degrees(np.arctan(cy[1]-cy[0])-np.arctan(y[2,1]-y[2,0]))))
                if near:
                    assert abs(frame['c2']['near_heading_change_deg']) < 1e-7
        c['frames'].append(frame)
    c['endpoint'] = {}
    # C1_C2 is index 3 in the original motion array; C2 shares Gate index 2.
    for m, j in [('B', 0), ('C1', 1), ('Gate', 2), ('C1_C2', 3), ('C2', 2)]:
        c['endpoint'][m] = dict(position_error_m=float(a['endpoint_error'][endpoint_index, j]), ego_heading_error_deg=float(abs(a['yaw_error_deg'][endpoint_index, j])))
    return c


def adaptive_case():
    sid = 'chunk3_1427539891ec_3'
    tag = sid.rsplit('_', 1)[0]
    d, held = gate_stream(tag, sid)
    pos = list(d['ids']).index(sid);begin, end = int(d['begin'][pos]), int(d['end'][pos])
    start = int(d['times'][begin]);relative_t = (d['times'] - start) * 1e-9
    b, _ = trajectory(d, (0., 0., 0.));c1, _ = trajectory(d)
    ix = np.searchsorted(d['ticks'], np.arange(len(d['times'])), side='right') - 1
    rates = d['rates'][ix] * held
    gate, _ = trajectory(dict(d, rates=rates, ticks=np.arange(len(rates))))
    ref = relative(d['reference'], begin)
    paths = dict(B=relative(b, begin), C1=relative(c1, begin), Gate=relative(gate, begin))
    record = read(f'{GATE_ROOT}/validation/{tag}.result.json')
    score = next(r for r in record['payload']['scenarios'] if r['scenario_id'] == sid)['metrics']['kin_onpolicy_e008']['endpoint_m']
    assert abs(motion_metrics(ref[end], paths['Gate'][end])['position_error_m'] - score) < 2e-6
    c = base_case('adaptive', 'Adaptive correction', 'Motion', 'Kinematic gains change the contribution of the frozen residual.',
                  'The Gate reduces a harmful C1 correction in this selected validation window. A small gain changes future increments; it does not reset the accumulated trajectory.',
                  ['B', 'C1', 'Gate'], ['B', 'C1', 'Gate'], 'motion',
                  'Selected after evaluation for a large four-second C1-to-Gate improvement. Illustrative, not a frequency estimate.')
    c.update(dataset='comma2k19', split='Development validation', source_case_id=sid,
             sources=[f'{GATE_ROOT}/dataset/{tag}.npz', f'{GATE_ROOT}/validation/{tag}.result.json'],
             reference_quality='Fused motion reference; lane geometry is not exported in this case')
    for i in sample_indices(relative_t):
        at = float(relative_t[i]);poses = {m: p[i].tolist() for m, p in paths.items()}
        c['frames'].append(dict(t=at, source_timestamp_ns=str(int(d['times'][i])), poses=dict(Reference=ref[i].tolist(), **poses),
                                lanes={}, metrics={m: motion_metrics(ref[i], p[i]) for m, p in paths.items()},
                                gate=gate_at(d, held, int(d['times'][i])), c2=None, lane_sample_time_s=None))
    c['endpoint'] = {m: motion_metrics(ref[end], p[end]) for m, p in paths.items()}
    return c


def generic_case(kind):
    is_ford = kind == 'ford'
    rel = 'reports/model_genericity/media_v1/' + ('ford_improved' if is_ford else 'rav4_to_civic') + '/case.json'
    a = read(rel);t = np.asarray(a['t']);ref = np.asarray(a['reference']);paths = np.asarray(a['paths'])
    # Heading is a display tangent because the media JSON stores XY and signed
    # heading error, not native yaw. Scientific heading metrics use the stored error.
    tangent = np.unwrap(np.arctan2(np.gradient(ref[:, 1]), np.gradient(ref[:, 0])))
    method_names = ['B', 'C1', 'G2'] if is_ford else ['B', 'C1']
    c = base_case('ford' if is_ford else 'cross_vehicle', 'Ford adaptation' if is_ford else 'Cross-vehicle limitation',
                  'Transfer', 'Frozen C1 versus output-head adaptation.' if is_ford else 'RAV4 weights evaluated on Civic without target fitting.',
                  'The head-only model improves position in this selected Ford example. Aggregate results from the same log show a heading trade-off; one case is not an acceptance result.' if is_ford else 'The source-vehicle correction increases drift on this selected target case. This is a post-test high-damage example, not typical severity.',
                  method_names, method_names, 'motion',
                  'Post-evaluation illustrative selection from existing transfer case reports; preserves the recorded case values.')
    c.update(dataset='Ford Log 5' if is_ford else 'comma2k19 · RAV4 → Civic',
             split='One-log confirmation' if is_ford else 'Target-vehicle test', source_case_id=a['id'], sources=[rel],
             yaw_display='Reference tangent plus recorded signed heading error; display approximation',
             reference_quality='Offline fused-velocity/navigation proxy; no lane geometry exported',
             motion_frame='Common dropout-origin local XY comparison from the transfer report')
    for i in sample_indices(t):
        metrics={};poses={}
        for j,m in enumerate(method_names):
            poses[m]=[*paths[j,i].tolist(),float(tangent[i]+np.deg2rad(a['heading'][j][i]))]
            metrics[m]=dict(position_error_m=float(a['error'][j][i]),ego_heading_error_deg=float(abs(a['heading'][j][i])))
        c['frames'].append(dict(t=float(t[i]), poses=dict(Reference=[*ref[i].tolist(),float(tangent[i])], **poses),
                                lanes={},metrics=metrics,gate=None,c2=None,lane_sample_time_s=None))
    end=int(np.argmin(abs(t-4)))
    c['endpoint']={m:dict(position_error_m=float(a['endpoint'][j]),ego_heading_error_deg=float(abs(a['heading'][j][end]))) for j,m in enumerate(method_names)}
    return c


def support_case(key='support', sid='chunk1_0b273bdb52d9_7', title='When lane support ends',
                 subtitle='An unavailable lane stays unavailable.',
                 story='Finite camera geometry expires as the vehicle moves. C2 keeps the upstream support mask; it cannot create a new observed lane beyond that support.',
                 selection='Existing four-second RAV4 test example; selected to illustrate support loss and subsequent return.'):
    rows = read('outputs/C2_full_v1/scenarios.json')
    row = next(r for r in rows if r['scenario_id']==sid)
    rel=f'outputs/C2_full_v1/{row["tag"]}/metrics.npz';a=arrays(rel)
    use=np.flatnonzero(a['scenario_index']==int(row['scenario_id'].rsplit('_',1)[1]))
    c=base_case(key, title, 'Lane', subtitle, story,
                ['C1','C2_original'],['C1','C2_original'],'lane',selection)
    c.update(dataset='comma2k19',split='Frozen C2 test',source_case_id=row['scenario_id'],sources=[rel],
             initial_time_s=.2,dropout=dict(start_s=0.,end_s=float(row['duration_s'])),
             camera=dict(reacquired=row['reacquired_within_2s'],delay_s=row['reacquisition_delay_s'],status_scope='Recorded window-level reacquisition; per-event acceptance not exported'),
             reference_quality='Unreviewed lane pseudo-reference; no motion trace in this case')
    scored = use[a['dropout'][use]]
    common_primary = a['valid'][scored, 2:4]
    c['lane_summary'] = {}
    for method, j in [('C1', 0), ('C2_original', 2)]:
        errors = abs(a['error_m'][scored, j, 2:4])[common_primary]
        c['lane_summary'][method] = dict(mae_m=None if not len(errors) else float(errors.mean()),
                                        common_points=int(len(errors)))
        frozen_score = row['scores'][j]
        assert len(errors) == frozen_score['valid_primary_points']
        expected = frozen_score['primary_point_mae_m']
        assert expected is None if not len(errors) else abs(float(errors.mean()) - expected) < 2e-6
    for i in use:
        ref=a['reference_y_m'][i];rv=a['reference_valid'][i];sm=a['prediction_valid'][i]
        f=dict(t=float((int(a['query_ns'][i])-row['start_ns'])*1e-9),poses={},lanes={'Reference':lane_entry(ref,rv)},metrics={},gate=None,c2=None)
        f['lane_sample_time_s']=f['t']
        for m,j in [('C1',0),('C2_original',2)]:
            y=a['prediction_y_m'][i,j];f['lanes'][m]=lane_entry(y,sm)
            f['metrics'][m]=lane_metrics(y,ref,a['valid'][i],a['valid'][i])
        c['frames'].append(f)
    c['endpoint']={}
    return c


def transfer_case(key, folder, title, subtitle, story, dataset, split, mapping):
    """Adapt an existing transfer report without inventing unavailable telemetry."""
    rel = f'reports/model_genericity/media_v1/{folder}/case.json'
    a = read(rel)
    t = np.asarray(a['t']);ref = np.asarray(a['reference']);paths = np.asarray(a['paths'])
    tangent = np.unwrap(np.arctan2(np.gradient(ref[:, 1]), np.gradient(ref[:, 0])))
    methods = [method for method, _ in mapping]
    c = base_case(key, title, 'Transfer', subtitle, story, methods, methods, 'motion',
                  'Post-evaluation illustrative selection from existing transfer reports; not an estimate of typical frequency or an independent acceptance test.')
    c.update(dataset=dataset, split=split, source_case_id=a['id'], sources=[rel],
             yaw_display='Reference tangent plus recorded signed heading error; display approximation',
             reference_quality='Offline fused-velocity/navigation proxy; no lane geometry exported',
             motion_frame='Common dropout-origin local XY comparison from the transfer report')
    for i in sample_indices(t):
        poses = {};metrics = {}
        for method, j in mapping:
            poses[method] = [*paths[j, i].tolist(), float(tangent[i] + np.deg2rad(a['heading'][j][i]))]
            metrics[method] = dict(position_error_m=float(a['error'][j][i]),
                                   ego_heading_error_deg=float(abs(a['heading'][j][i])))
        c['frames'].append(dict(t=float(t[i]), poses=dict(Reference=[*ref[i].tolist(), float(tangent[i])], **poses),
                                lanes={}, metrics=metrics, gate=None, c2=None, lane_sample_time_s=None))
    end = int(np.argmin(abs(t - a['duration_s'])))
    c['dropout']['end_s'] = float(a['duration_s'])
    c['endpoint'] = {method: dict(position_error_m=float(a['endpoint'][j]),
                                 ego_heading_error_deg=float(abs(a['heading'][j][end]))) for method, j in mapping}
    return c


def additional_cases():
    """Coverage-oriented examples, appended so the original six stay unchanged."""
    cases = [
        native_case('gate_tradeoff', 'chunk4_e5a5ae100e14_7', 'Gate: useful correction reduced', 'Motion',
                    'Four-second window: Gate improves on B but loses part of the C1 benefit.',
                    'Endpoint errors are B 5.751 m, C1 0.805 m and Gate 3.093 m. Reducing the residual can also weaken a useful correction; smaller gains alone do not guarantee a better trajectory.',
                    ['B', 'C1', 'Gate'], 'motion'),
        native_case('physics_better', 'chunk1_117ae22925fa_7', 'Physics remains better', 'Motion',
                    'A target window where neither learned correction beats the physics baseline.',
                    'Endpoint errors are B 1.905 m, C1 3.404 m and Gate 3.403 m. This example retains a failure case alongside the improvements.',
                    ['B', 'C1', 'Gate'], 'motion'),
        native_case('remaining_tail', 'chunk8_0d36c5ebe019_7', 'Remaining motion error', 'Motion',
                    'Gate helps C1, while the physics baseline still has the smallest endpoint error.',
                    'Gate reduces endpoint error from 2.728 m to 1.846 m; B reaches 0.642 m. An improvement against C1 does not by itself establish an improvement against B.',
                    ['B', 'C1', 'Gate'], 'motion'),
        native_case('motion_lane_tradeoff', 'chunk9_909c92c26cd6_3', 'Motion and lane can disagree', 'Lane',
                    'Compare the endpoint metric with the supported lane metric.',
                    'Gate increases endpoint error from 0.282 m to 0.553 m, while primary lane MAE falls from about 0.072 m to 0.014 m. Motion and lane geometry require separate comparisons.',
                    ['C1', 'Gate'], 'lane'),
        native_case('gate_small_change', 'chunk7_12732dec6f6b_7', 'Gate: little change', 'Motion',
                    'Nearly identical C1 and Gate endpoint errors in this window.',
                    'C1 and Gate both end near 4.669 m, versus B at 3.631 m. Adaptive fusion does not produce a substantial improvement in every recorded window.',
                    ['B', 'C1', 'Gate'], 'motion'),
    ]
    lane_cases = [
        ('lane_1s', 'chunk9_96e85c228b20_0', 'Lane correction: 1 s',
         'Short interruption with a large supported-lane improvement.',
         'Primary lane MAE decreases from 0.980 m to 0.257 m over 40 valid primary points. This is a selected strong-improvement example, not the average outcome.'),
        ('lane_2s_return', 'chunk1_0b273bdb52d9_5', 'Lane correction: 2 s',
         'Prompt accepted camera return after a two-second interruption.',
         'Primary lane MAE decreases from 0.133 m to 0.121 m. The recorded reacquisition delay is about 0.078 s; the window is not marked as reinitialized after expiry.'),
        ('lane_3s', 'chunk10_7cb018ec1e83_6', 'Lane correction: 3 s',
         'Partial primary support during a three-second interruption.',
         'Primary lane MAE decreases from 1.385 m to 0.800 m over 43 valid primary points. The remaining error and limited coverage are both visible.'),
        ('lane_regression', 'chunk2_923f76d6d60a_7', 'C2: lane regression',
         'A four-second counterexample where lane correction increases error.',
         'Primary lane MAE rises from 0.073 m to 0.406 m over 62 valid primary points. C2 preserves the upstream support mask even when its correction is harmful.'),
        ('lane_no_support', 'chunk1_fe7f6148cfe7_0', 'No scorable lane support',
         'A one-second window without valid primary lane comparisons.',
         'There are no common-valid 5/10 m points, so both lane scores remain unavailable rather than zero. No accepted reacquisition is recorded within the two-second check interval.'),
        ('lane_no_return', 'chunk1_0b273bdb52d9_6', 'No accepted camera return',
         'A three-second interruption with scorable dropout geometry.',
         'Primary lane MAE is 0.121 m for C1 and 0.116 m for C2. No accepted reacquisition is recorded within two seconds after dropout; scheduled availability is not proof of an accepted measurement.'),
        ('lane_large_error', 'chunk5_63226adcc46a_5', 'Large remaining lane error',
         'A two-second window with high error and limited primary support.',
         'Primary lane MAE is 2.124 m for C1 and 2.210 m for C2 over 20 valid primary points. This example shows a correction that leaves a large residual error.'),
        ('lane_sustained_support', 'chunk3_3b59793b5590_3', 'Lane support throughout',
         'All six lookaheads remain supported during the four-second dropout.',
         'Primary lane MAE decreases from 0.031 m to 0.026 m over 160 valid primary points. Unlike the support-loss example, geometry remains available throughout the scored dropout.'),
        ('lane_equal_score', 'chunk1_729beaf13a68_1', 'Unchanged primary lane score',
         'A two-second example with equal C1 and C2 primary scores.',
         'Both methods have primary lane MAE about 0.103 m over 80 valid primary points. Equality at 5/10 m does not establish that the correction model was inactive at every lookahead.'),
    ]
    for key, sid, title, subtitle, story in lane_cases:
        cases.append(support_case(key, sid, title, subtitle, story,
                     'Post-evaluation illustrative selection from the frozen C2 test; covers duration, support, reacquisition and correction outcomes, not their frequency.'))
    cases.extend([
        transfer_case('ford_physics_better', 'ford_regressed', 'Ford: physics remains better',
                      'Output-head adaptation improves C1 but remains worse than B.',
                      'Endpoint errors are B 0.641 m, frozen C1 1.244 m and adapted C1 1.156 m. This is the adverse Ford example selected from the same one-log confirmation as the positive case; the adapted C1 head has 99 parameters.',
                      'Ford Log 5', 'One-log confirmation', [('B', 0), ('C1', 1), ('G2', 2)]),
        transfer_case('civic_to_rav4', 'civic_to_rav4', 'Civic → RAV4',
                      'Reverse-direction vehicle transfer without fitting the target vehicle.',
                      'Endpoint error rises from B 2.153 m to frozen C1 4.767 m. Together with the original RAV4-to-Civic example, this shows that both transfer directions need evaluation; these selected failure examples do not establish a required training strategy.',
                      'comma2k19 · Civic → RAV4', 'Target-vehicle test', [('B', 0), ('C1', 1)]),
        transfer_case('nuscenes_frozen', 'nuscenes_scene-0103', 'nuScenes: frozen transfer',
                      'Motion-only comparison on scene-0103.',
                      'Endpoint errors are B 0.231 m and frozen C1 0.481 m. This is one scene from a two-scene confirmation subset, with a fused navigation reference and no verified lane ground truth.',
                      'nuScenes · scene-0103', 'Two-scene confirmation subset', [('B', 0), ('C1', 1)]),
        transfer_case('nuscenes_gate_head', 'nuscenes_scene-0916', 'nuScenes: adapted Gate head',
                      'Motion-only comparison on scene-0916 with a 75-parameter Gate output head.',
                      'Endpoint errors are B 0.328 m, frozen C1 1.025589 m and adapted Gate 1.025477 m. The adaptation gives almost no endpoint gain here. This Gate head differs from the 99-parameter Ford C1 head; alpha telemetry is not present in the saved media.',
                      'nuScenes · scene-0916', 'Two-scene confirmation subset', [('B', 0), ('C1', 1), ('Gate', 2)]),
    ])
    return cases


def main():
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--output',type=Path,default=ROOT/'demo/ui/data')
    args=parser.parse_args();out=args.output.resolve()
    if not out.is_relative_to((ROOT/'demo').resolve()):parser.error('Output must stay inside demo/.')
    out.mkdir(parents=True,exist_ok=True)
    cases=[
        native_case('motion','chunk3_0241edde5005_3','Motion residual','Motion','B and C1 during a four-second camera interruption.',
                    'C1 reduces endpoint drift in this selected window. The Gate is also available for comparison; in this window it gives back part of the C1 benefit.', ['B','C1'],'motion'),
        adaptive_case(),
        native_case('lane','chunk5_8a628b6edc2c_3','Lane geometry correction','Lane','Compare upstream lane geometry with C2-v2.',
                    'C2 improves the supported lane in this example. The valid 0–1 m pair keeps its heading; far-lookahead support still disappears during the dropout.', ['Gate','C2'],'lane'),
        support_case(),generic_case('ford'),generic_case('cross')]
    cases.extend(additional_cases())
    b=read('outputs/B_vehicle_v3/summary.json');c1=read('outputs/C1_full_v1/summary.json');c2=read('outputs/C2_full_v1/summary.json')
    gate=read(GATE_ROOT+'/result.json');pair=read('outputs/C1_gate_C2_transfer/validation_run01/result.json')
    ford=read('outputs/C1_Ford_G2_head_v2/summary.json');cross=read('outputs/cross_vehicle_rav4_civic/target_cross_v1/final_report.json')
    cost=read('reports/model_complexity_genericity/evidence.json')
    evidence=dict(motion=dict(B=b['statistics']['test']['4']['motion_endpoint']['mean'],C1=c1['statistics']['test']['4']['motion_endpoint']['mean'],scope='Frozen test · 32 sessions · four-second session-balanced mean'),
                  gate=dict(before=gate['checkpoints']['kin_onpolicy_e008']['horizons']['4']['v1_mean_m'],after=gate['checkpoints']['kin_onpolicy_e008']['horizons']['4']['mean_m'],scope='Development validation · 1,063 four-second windows'),
                  lane=dict(before=c2['statistics']['test']['methods'][0]['objective'],after=c2['statistics']['test']['methods'][2]['objective'],scope='Frozen C2 test · 32 sessions · primary pseudo-lane MAE'),
                  combined=dict(value=pair['methods'][4]['common_support']['objective'],scope='Common-support validation · Gate + C2'),
                  ford=ford['Ford_confirmation'],cross={k:[s['endpoint_mean_route_duration_balanced_m'] for s in v['scores'][:2]] for k,v in cross['directions'].items()},parameters=cost['models']['total']['parameters'])
    for c in cases:
        c['time_start_s']=c['frames'][0]['t'];c['time_end_s']=c['frames'][-1]['t']
        c['nominal_hz']=20;c['has_motion']=any(f['poses'] for f in c['frames']);c['has_lane']=any(f['lanes'] for f in c['frames'])
    bundle=clean(dict(version='demo_v2',title='Dead Reckoning Replay Workbench',grid=GRID,methods=METHODS,scenarios=cases,
                      study_results=evidence,sources=SOURCES,source_policy='Read-only frozen artifacts; native timestamps and validity retained',
                      conventions=dict(position='m',yaw='rad',heading_error='deg',axes='x forward, y left, yaw CCW',
                                       lane_metric='Instantaneous absolute mean at 5/10 m, both common-valid; not session-macro primary MAE',
                                       road='Illustrative ribbon, 3.6 m width; not measured lane boundaries')))
    encoded=json.dumps(bundle,allow_nan=False,separators=(',',':'))
    (out/'bundle.json').write_text(encoded);(out/'bundle.js').write_text('window.DEMO_DATA='+encoded+';\n')
    (out/'cases').mkdir(exist_ok=True)
    for c in bundle['scenarios']:(out/'cases'/(c['id']+'.json')).write_text(json.dumps(c,allow_nan=False,separators=(',',':')))
    (out/'scenarios.json').write_text(json.dumps([{k:c[k] for k in ['id','title','category','dataset','split','default_view']} for c in bundle['scenarios']],indent=2))
    assert all(sha(ROOT/p)==h for p,h in SOURCES.items())
    (ROOT/'demo/checks/export.json').write_text(json.dumps(dict(status='PASS',version='demo_v2',scenarios=len(cases),frames=sum(len(c['frames']) for c in cases),source_files=len(SOURCES),source_unchanged=True,bundle_sha256=sha(out/'bundle.json'),exporter_sha256=sha(Path(__file__)),trained=False),indent=2))
    print('Exported',len(cases),'recorded scenarios;',sum(len(c['frames']) for c in cases),'frames;',len(SOURCES),'source hashes.')


if __name__=='__main__':main()
