'use strict';

// Species-level planning only: compatible mates (possibly extra copies) are assumed.
// The caller loads the game tables only when the Route tool is actually used.
function createPlanner({pals, rules, eligible}) {
  if (!Array.isArray(pals) || !pals.length || !Array.isArray(rules) ||
      !Array.isArray(eligible) || !eligible.length) {
    throw Error('Missing breeding tables.');
  }
  const key = id => String(id || '').trim().toLowerCase();
  const catalog = new Map();
  for (const p of pals) {
    if (!key(p.id) || catalog.has(key(p.id))) throw Error('Invalid or duplicate Pal ID.');
    catalog.set(key(p.id), p);
  }
  function resolve(id) {
    const p = catalog.get(key(id));
    if (!p) throw Error('Unknown Pal ID: ' + id);
    return p.id; // Keep the app's original spelling.
  }
  const pool = eligible.map(({id, rank, priority}) => {
    if (!(Number.isFinite(rank) && rank > 0 && Number.isFinite(priority))) {
      throw Error('Invalid ordinary breeding rank or priority.');
    }
    return {id: resolve(id), rank, priority};
  });
  const nearest = new Map();
  function ordinaryChild(a, b) {
    const x = a.breeding?.combiRank, y = b.breeding?.combiRank;
    if (!(Number.isFinite(x) && x > 0 && Number.isFinite(y) && y > 0)) return null;
    const rank = Math.ceil((x + y) / 2);
    if (!nearest.has(rank)) {
      let best = null, distance = Infinity, tied = false;
      for (const child of pool) {
        const d = Math.abs(child.rank - rank);
        if (d < distance || (d === distance && child.priority > best.priority)) {
          best = child;
          distance = d;
          tied = false;
        } else if (d === distance && child.priority === best.priority && child.id !== best.id) {
          tied = true;
        }
      }
      nearest.set(rank, tied ? null : best.id);
    }
    return nearest.get(rank);
  }

  // A special rule blocks ordinary prediction for this unordered pair even
  // if only one sex combination is known. Conflicting rules fail closed.
  const pairKey = (x, y) => x < y ? x + '\0' + y : y + '\0' + x;
  const specials = new Map();
  const orientations = [['Male', 'Female'], ['Female', 'Male']];
  const fits = (pal, sex) => pal.breeding?.maleProbability !== (sex === 'Male' ? 0 : 100);
  for (const r of rules) {
    const x = resolve(r.parentTribeA), y = resolve(r.parentTribeB);
    const child = resolve(r.childCharacterId);
    const k = pairKey(x, y);
    if (!specials.has(k)) specials.set(k, new Map());
    const matches = specials.get(k);
    for (const [sx, sy] of orientations) {
      if ((r.parentGenderA && r.parentGenderA !== sx) ||
          (r.parentGenderB && r.parentGenderB !== sy)) continue;
      const male = sx === 'Male' ? x : y;
      matches.set(male, matches.has(male) && matches.get(male) !== child ? null : child);
    }
  }

  // The planner and picker use identical precedence, sex and tie rules.
  function forPair(a, b, pa, pb, offer) {
    const rulesForPair = specials.get(pairKey(a, b));
    if (!rulesForPair && a === b) return; // no inferred self shortcuts
    const plain = rulesForPair ? null : ordinaryChild(pa, pb);
    if (!rulesForPair && !plain) return;
    const fromMale = fits(pa, 'Male') && fits(pb, 'Female') ?
      (rulesForPair ? rulesForPair.get(a) : plain) : null;
    const fromFemale = fits(pa, 'Female') && fits(pb, 'Male') ?
      (rulesForPair ? rulesForPair.get(b) : plain) : null;
    if (fromMale === fromFemale) offer(fromMale, null, null, rulesForPair ? 'special' : 'ordinary');
    else {
      offer(fromMale, 'Male', 'Female', rulesForPair ? 'special' : 'ordinary');
      offer(fromFemale, 'Female', 'Male', rulesForPair ? 'special' : 'ordinary');
    }
  }

  function plan({ownedIds, targetId, maxDepth = catalog.size}) {
    if (!Array.isArray(ownedIds) || !ownedIds.length) throw Error('Select at least one starting Pal.');
    if (!Number.isSafeInteger(maxDepth) || maxDepth < 0) throw Error('Invalid generation limit.');
    const target = resolve(targetId);
    const known = new Map(ownedIds.map(id => [resolve(id), null]));
    const list = [...known.keys()];
    let depth = 0, start = 0;
    const result = (status, steps = []) => ({status, depth, steps, reachableCount: known.size});
    if (known.has(target)) return result('owned');

    while (start < list.length) {
      const next = new Map();
      // Only pairs touching the latest frontier are new. Each pair is checked
      // once, and no newly bred child is available until the next generation.
      for (let i = start; i < list.length; i++) {
        const b = list[i], pb = catalog.get(key(b));
        for (let j = 0; j <= i; j++) {
          const a = list[j], pa = catalog.get(key(a));
          function offer(childId, genderA, genderB, kind) {
            if (!childId || known.has(childId)) return;
            // Prefer simpler branches among equally shallow routes. The
            // objective is generations, not minimum eggs or real elapsed time.
            const cost = 1 + (known.get(a)?.cost || 0) + (known.get(b)?.cost || 0);
            if (next.has(childId) && next.get(childId).cost <= cost) return;
            next.set(childId, {
              cost, step: {childId, parentAId: a, parentBId: b, genderA, genderB,
                generation: depth + 1, kind}
            });
          }
          forPair(a, b, pa, pb, offer);
        }
      }
      if (!next.size) return result('unreachable');
      if (depth >= maxDepth) return result('limit');
      start = list.length;
      for (const [id, entry] of next) {
        list.push(id);
        known.set(id, entry);
      }
      depth++;
      if (known.has(target)) {
        // One recipe per required species, including shared intermediate parents.
        const required = new Set([target]), steps = [];
        for (let i = list.length - 1; i >= 0; i--) {
          if (!required.has(list[i])) continue;
          const step = known.get(list[i])?.step;
          if (!step) continue;
          required.add(step.parentAId);
          required.add(step.parentBId);
          steps.push(step);
        }
        return result('found', steps.reverse());
      }
    }
    return result('unreachable');
  }
  const ordinaryIds = new Set(pool.map(p => p.id));
  // Only run on demand, in the worker. A suggestion is never a starting Pal.
  plan.parents = function({targetId, ownedIds = []}) {
    const target = resolve(targetId), owned = new Set(ownedIds.map(resolve));
    const pairs = [];
    let requiresTarget = false;
    for (let i = 0; i < pals.length; i++) {
      const pa = pals[i], a = pa.id;
      for (let j = i; j < pals.length; j++) {
        const pb = pals[j], b = pb.id;
        forPair(a, b, pa, pb, (child, genderA, genderB, kind) => {
          if (child !== target) return;
          if (a === target || b === target) { requiresTarget = true; return; }
          const specialA = !ordinaryIds.has(a), specialB = !ordinaryIds.has(b);
          const missing = Number(!owned.has(a)) + Number(!owned.has(b) && b !== a);
          pairs.push({parentAId:a, parentBId:b, genderA, genderB, kind, specialA, specialB, missing});
        });
      }
    }
    // Don't suggest hunting a second species when one extra parent is enough.
    const priority = p => p.kind === 'special' ? 0 : p.specialA || p.specialB ? 1 : 2;
    pairs.sort((a,b) => a.missing - b.missing || priority(a) - priority(b));
    return {pairs, requiresTarget};
  };
  return plan;
}

if (typeof module !== 'undefined') module.exports = createPlanner;
if (typeof self !== 'undefined' && typeof document === 'undefined') {
  let plan;
  self.onmessage = ({data}) => {
    const requestId = data?.requestId;
    try {
      if (data?.kind === 'init') {
        plan = null;
        plan = createPlanner(data);
        self.postMessage({kind: 'ready'});
        return;
      }
      if (data?.kind === 'parents' && plan) {
        self.postMessage({kind:'result', requestId, ...plan.parents(data)});
        return;
      }
      if (data?.kind !== 'plan' || !plan) throw Error('Initialize the planner first.');
      self.postMessage({kind: 'result', requestId, ...plan(data)});
    } catch (error) {
      self.postMessage({kind: 'error', requestId, message: error.message});
    }
  };
}
