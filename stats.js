/* Pure statistics over rs.ge bracketed income data.
 *
 * Every record is 31 brackets of [people, totalIncome]. Brackets are
 * right-open [lo, hi); the last is open-ended (>= 100,000).
 *
 * No DOM, no globals beyond the one export, so it can be unit-tested in Node.
 */
(function (root) {
  "use strict";

  // Bracket geometry lives with the data, not here - callers pass D.ranges.

  function totals(buckets) {
    let people = 0, income = 0;
    for (const [c, a] of buckets) { people += c; income += a; }
    return { people, income };
  }

  function mean(buckets) {
    const t = totals(buckets);
    return t.people ? t.income / t.people : 0;
  }

  /* The mean income inside one bracket. For the open-ended top bracket this is
   * the only thing we know about its shape, which is why any percentile that
   * lands up there is an approximation rather than a read-off. */
  function bracketMean(buckets, ranges, i) {
    const [c, a] = buckets[i];
    if (c > 0) return a / c;
    const r = ranges[i];
    return r.hi == null ? r.lo : (r.lo + r.hi) / 2;
  }

  /* Value at percentile p (0-100).
   *
   * Linear interpolation on the *count* axis within the containing bracket:
   * if the target rank sits 30% of the way through a bracket's people, we
   * return the point 30% of the way across its width. That assumes people are
   * spread evenly inside the bracket - fine for the ₾100-wide low brackets,
   * coarser for the ₾1,200-and-up ones, and openly an estimate in the top one,
   * where the bracket has no upper edge and we fall back to its mean. */
  function percentileValue(buckets, ranges, p) {
    const { people } = totals(buckets);
    if (!people) return 0;
    const target = (p / 100) * people;
    let cum = 0;
    for (let i = 0; i < buckets.length; i++) {
      const c = buckets[i][0];
      if (c === 0) continue;
      if (cum + c >= target) {
        const r = ranges[i];
        if (r.hi == null) return bracketMean(buckets, ranges, i);
        const within = (target - cum) / c;          // 0..1 inside this bracket
        return r.lo + within * (r.hi - r.lo);
      }
      cum += c;
    }
    const last = ranges[ranges.length - 1];
    return last.hi == null ? last.lo : last.hi;
  }

  /* Inverse of the above: what share of earners sit at or below `amount`.
   * Returns 0-100. Exact inverse of percentileValue inside closed brackets. */
  function percentileOf(buckets, ranges, amount) {
    const { people } = totals(buckets);
    if (!people) return 0;
    let cum = 0;
    for (let i = 0; i < buckets.length; i++) {
      const c = buckets[i][0];
      const r = ranges[i];
      if (r.hi != null && amount >= r.hi) { cum += c; continue; }
      if (amount <= r.lo) break;
      if (c === 0) continue;
      if (r.hi == null) {
        // Open top bracket: no width to interpolate across. Treat everyone in
        // it as above the amount unless the amount clears its mean.
        const m = bracketMean(buckets, ranges, i);
        if (amount > m) cum += c;
        break;
      }
      cum += c * ((amount - r.lo) / (r.hi - r.lo));
      break;
    }
    return Math.min(100, Math.max(0, (cum / people) * 100));
  }

  /* Gini over the bracketed Lorenz curve, using each bracket's own mean income.
   * Bracketing biases this slightly low - within-bracket spread is invisible -
   * so it is a floor on true inequality, not a point estimate. */
  function gini(buckets) {
    const t = totals(buckets);
    if (!t.people || !t.income) return 0;
    let cumPeople = 0, cumIncome = 0, area = 0;
    for (const [c, a] of buckets) {
      if (c === 0) continue;
      const pPrev = cumPeople / t.people, iPrev = cumIncome / t.income;
      cumPeople += c; cumIncome += a;
      const pNow = cumPeople / t.people, iNow = cumIncome / t.income;
      area += (pNow - pPrev) * (iNow + iPrev) / 2;   // trapezoid under Lorenz
    }
    return 1 - 2 * area;
  }

  /* Share of all income taken by the top `pct` percent of earners. */
  function topShare(buckets, pct) {
    const t = totals(buckets);
    if (!t.people || !t.income) return 0;
    const cutoff = t.people * (1 - pct / 100);
    let cum = 0, income = 0;
    for (let i = buckets.length - 1; i >= 0; i--) {
      const [c, a] = buckets[i];
      if (c === 0) continue;
      const remaining = t.people - cum - c;
      if (remaining >= cutoff) { cum += c; income += a; continue; }
      const take = Math.max(0, t.people - cutoff - cum);
      income += a * (take / c);
      break;
    }
    return (income / t.income) * 100;
  }

  root.SalaryStats = {
    totals, mean, bracketMean, percentileValue, percentileOf, gini, topShare,
  };
})(typeof globalThis !== "undefined" ? globalThis : this);
