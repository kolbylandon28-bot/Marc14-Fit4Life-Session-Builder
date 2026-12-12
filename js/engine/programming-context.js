/* ---------- the resolved programming context (spec sections 1, 2, 19) ---------- */
/* One place that answers "what is this client allowed to be asked for today", resolved ONCE per
   session and then read - instead of each builder re-deriving it from the spec, and some
   re-deriving nothing at all. buildCardioSession was the proof: the only safety effort cap in
   the engine sat on line 53 of buildSession, and the cardio route returns on line 7.

   Today this carries exactly ONE populated bound, intensity, because that is the only bound the
   engine already computes. The seam is the point of this increment, not new numbers. The other
   bounds are declared and empty so the later increments widen this shape instead of inventing a
   second one beside it.

   Safety outranks programming. A bound here is a CEILING on what a goal, a phase, a readiness
   trend or a saved prescription may ask for, and the reason travels with it - `because` - so the
   client can be told why, and so the reason survives the per-block note overwrite. */

const PROGRAMMING_CONTEXT_VERSION = 1;

/* spec.injuries is the key every spec builder actually writes (generation.js, forms.js,
   readiness-progress.js). spec.limitations is kept as a fallback for a caller that passes it:
   same precedence buildSession already used. */
function programmingContextTags(spec) {
  const tags = (spec && (spec.injuries || spec.limitations)) || [];
  return Array.isArray(tags) ? tags.filter(Boolean).map(String) : [];
}

/* Number(null) is 0, and Number.isFinite(0) is true - so every "is there a bound" test written
   as Number.isFinite(Number(x)) answers YES for an absent bound and applies a floor of zero.
   That put "held back by a reported limitation" on every untagged client's card. One reader for
   all of them instead. */
function programmingBoundValue(value) {
  if (value === null || value === undefined || value === "") return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

function resolveProgrammingContext(spec) {
  const safe = spec || {}, tags = programmingContextTags(safe);
  const floor = programmingBoundValue(typeof limitationRirFloor === "function" ? limitationRirFloor(tags) : null);
  const hasFloor = floor !== null;
  const because = [], decisions = [];
  if (hasFloor) tags.forEach((tag) => {
    const rule = typeof LIMITATION_RULES !== "undefined" ? LIMITATION_RULES[tag] : null;
    if (!rule || programmingBoundValue(rule.rirFloor) === null) return;
    because.push(Object.freeze({
      source:"limitation", tag,
      label:(typeof INJURY_LABELS !== "undefined" && INJURY_LABELS[tag]) || tag,
      rirFloor:Number(rule.rirFloor),
    }));
  });
  if (hasFloor) decisions.push(Object.freeze({
    bound:"intensity", rule:"limitation_rir_floor", value:floor,
    why:"held back by a reported limitation",
  }));
  const holds = tags.filter((tag) => typeof limitationIsAbsoluteHold === "function" && limitationIsAbsoluteHold(safe, tag));
  if (holds.length) decisions.push(Object.freeze({
    bound:"intensity", rule:"absolute_hold", tags:Object.freeze([...holds]),
    why:"a clinician hold or a severe limitation is on file",
  }));
  return Object.freeze({
    version:PROGRAMMING_CONTEXT_VERSION,
    tags:Object.freeze([...tags]),
    holds:Object.freeze([...holds]),
    bounds:Object.freeze({
      intensity:Object.freeze({
        rirFloor:floor,
        rirCeiling:null,
        because:Object.freeze(because),
      }),
      /* Declared, empty, and read by nothing yet. Increments 5, 6 and 8 fill these. */
      load:Object.freeze({ maxLb:null, because:Object.freeze([]) }),
      reps:Object.freeze({ min:null, max:null, because:Object.freeze([]) }),
      tempo:Object.freeze({ eccentricMinSec:null, pauseMinSec:null, because:Object.freeze([]) }),
      range:Object.freeze({ cap:null, because:Object.freeze([]) }),
      rest:Object.freeze({ minSec:null, because:Object.freeze([]) }),
      complexity:Object.freeze({ maxTier:null, because:Object.freeze([]) }),
    }),
    decisions:Object.freeze(decisions),
  });
}

/* A caller that already holds a context reuses it; one that does not gets a fresh one. Keeps
   every build path on the same resolution without threading an argument through all of them. */
function programmingContextFor(spec, ctx) {
  return ctx && ctx.version === PROGRAMMING_CONTEXT_VERSION ? ctx : resolveProgrammingContext(spec);
}

/* The ONE place a prescription meets the effort bound. holdEffortBack records the floor ON the
   prescription as rx.rirFloor, so a phase shift or a readiness cap running weeks later cannot
   quietly undo it - that mechanism already exists, and this keeps using it rather than adding a
   second one. The note text is byte-identical to the one applyLimitationRxCaps used, so nothing
   downstream reads differently on the resistance path. */
function withProgrammingIntensity(ctx, rx) {
  const bound = ctx && ctx.bounds && ctx.bounds.intensity;
  const floor = programmingBoundValue(bound && bound.rirFloor);
  if (!rx || floor === null) return rx;
  const before = JSON.stringify(rx.rir);
  const out = holdEffortBack(rx, floor, "held back by a reported limitation");
  /* The floor is RECORDED either way, so a phase shift weeks later cannot breach it. But a
     prescription that already sat at or under the floor was not held back, and saying so
     replaces a useful coaching note with a false one: an aerobic base at rir 4-6 reads
     "conversational; finish able to continue" until a floor of 4 overwrites it for nothing. */
  if (JSON.stringify(out.rir) === before && rx.note) return withEffortText({ ...out, note:rx.note });
  return out;
}

/* A saved per-exercise prescription is a PROPOSAL, not permission to go round the back of a
   safety bound. The merge that applies it was a bare spread with nothing after it, so the floor
   already recorded on the prescription sat there unenforced: a client held at RIR 4 by a
   reported limitation came back at RIR 0, load 95% of 1RM, tempo explosive - with rirFloor 4
   still on the object - and auditWorkout scored that session 98 out of 100 and passed it.
   Because this merge runs inside finalizeGeneratedSession, which is the LAST step of both live
   build paths, it also undid the coach's own "reduce" decision and the readiness hold.

   Nothing here invents a number. It re-runs the enforcement the spread skipped, keeps the
   TIGHTER of every bound it can see, and records what the coach asked for so an overruled
   saved number is visible instead of silently discarded. */
function withResolvedSavedRx(prior, saved, ctx) {
  const base = prior || {}, want = saved || {}, merged = { ...base, ...want };
  const bound = ctx && ctx.bounds && ctx.bounds.intensity;
  const floors = [base.rirFloor, want.rirFloor, bound && bound.rirFloor].map(programmingBoundValue).filter((v) => v !== null);
  if (floors.length) merged.rirFloor = Math.max.apply(null, floors);
  const ceilings = [base.rirCeiling, want.rirCeiling, bound && bound.rirCeiling].map(programmingBoundValue).filter((v) => v !== null);
  if (ceilings.length) merged.rirCeiling = Math.min.apply(null, ceilings);
  const asked = normalizeRir(want.rir), out = withEffortText(merged);
  if (asked && JSON.stringify(normalizeRir(out.rir)) !== JSON.stringify(asked)) out.overruled = {
    bound:"intensity", asked, applied:normalizeRir(out.rir),
    rirFloor:programmingBoundValue(merged.rirFloor), rirCeiling:programmingBoundValue(merged.rirCeiling),
    why:"a saved prescription cannot ask for more than a recorded safety bound allows",
  };
  return out;
}

/* Narrowing is how a later caller adds a bound without being able to loosen one: the result is a
   new frozen context, every bound at least as tight as it was. Nothing calls this yet - it is
   here so increments 4 to 8 have one way in, instead of each writing onto the context. */
function narrowProgrammingContext(ctx, patch) {
  const base = ctx && ctx.bounds ? ctx : resolveProgrammingContext(null);
  const want = (patch && patch.intensity) || {};
  const cur = base.bounds.intensity;
  const askedFloor = programmingBoundValue(want.rirFloor), askedCeiling = programmingBoundValue(want.rirCeiling);
  const curFloor = programmingBoundValue(cur.rirFloor), curCeiling = programmingBoundValue(cur.rirCeiling);
  const floor = askedFloor === null ? curFloor : curFloor === null ? askedFloor : Math.max(curFloor, askedFloor);
  const ceiling = askedCeiling === null ? curCeiling : curCeiling === null ? askedCeiling : Math.min(curCeiling, askedCeiling);
  const because = Object.freeze([...cur.because, ...(Array.isArray(want.because) ? want.because : [])]);
  return Object.freeze({
    ...base,
    bounds:Object.freeze({ ...base.bounds, intensity:Object.freeze({ rirFloor:floor, rirCeiling:ceiling, because }) }),
    decisions:Object.freeze([...base.decisions, ...(Array.isArray(patch && patch.decisions) ? patch.decisions : [])]),
  });
}
