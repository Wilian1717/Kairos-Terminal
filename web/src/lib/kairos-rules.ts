// Kairos's stop loss and target rules (worker/kairos/levels.py stop_and_tps),
// so the website can apply them at another price: when the price has moved
// since the last check, or for a "buy at a price" order. The numbers come from
// the report itself (plan.rules), never from a copy kept here.

export interface PlanRules {
  stop_buffer_atr: number;
  stop_min_atr: number;
  stop_max_atr: number;
  stop_fallback_atr: number;
  tp_r_multiples: number[];
  tp_snap_atr: number;
  tp_snap_offset_atr: number;
}

/** What a report saves so the same kind of plan can be made at another price. */
export interface PlanInputs {
  entry: number;
  atr: number;
  swing_lows: number[];
  /** support and resistance prices, sorted */
  levels: number[];
  rules: PlanRules;
}

export interface SimplePlan {
  stop: number;
  tps: number[];
}

/** Same steps, in the same order, as the Python version, so both give the same numbers. */
export function stopAndTps(entry: number, atr: number, swingLows: number[], resistances: number[], r: PlanRules): SimplePlan {
  const below = swingLows.filter((x) => x < entry);
  let stop = entry - r.stop_fallback_atr * atr;
  if (below.length) {
    const candidate = Math.max(...below) - r.stop_buffer_atr * atr;
    const dist = entry - candidate;
    // A stop that is too tight gets hit by noise, too wide risks too much: use the fallback
    if (r.stop_min_atr * atr <= dist && dist <= r.stop_max_atr * atr) stop = candidate;
  }
  const risk = entry - stop;
  const tps: number[] = [];
  let prev = entry;
  for (const mult of r.tp_r_multiples) {
    const tp = entry + mult * risk;
    let snapped = tp;
    // A resistance just below the target often stops the price: take profit just under it
    const near = resistances.filter((x) => tp - r.tp_snap_atr * atr <= x && x <= tp);
    if (near.length) snapped = Math.min(...near) - r.tp_snap_offset_atr * atr;
    if (snapped <= prev) snapped = tp; // keep targets above the buy price and going up
    tps.push(snapped);
    prev = snapped;
  }
  return { stop, tps };
}

/** Kairos's rules applied at `price`, with the swing lows and levels from its last check. */
export function planAt(inputs: PlanInputs, price: number): SimplePlan | null {
  if (!(inputs.atr > 0) || !(price > 0)) return null;
  const plan = stopAndTps(
    price,
    inputs.atr,
    inputs.swing_lows,
    inputs.levels.filter((x) => x > price),
    inputs.rules,
  );
  return plan.stop > 0 ? plan : null;
}
