/* Scrape rs.ge income statistics straight from the page.
 *
 * Why a browser snippet: the statistics endpoint is a same-origin POST that
 * needs the page's __RequestVerificationToken, and it is slow (a single query
 * can take one to four minutes). Running it here keeps the token handling
 * trivial and lets the queue survive while you do something else.
 *
 * How to use
 *   1. Open https://rs.ge  (the "სტატისტიკა" / statistics page).
 *   2. Paste this whole file into the DevTools console.
 *   3. RSGE.start(2026)              // or RSGE.start(2026, ['June','July'])
 *   4. RSGE.status()                 // poll until left === 0
 *   5. RSGE.dump()                   // copies gzip+base64 to the clipboard
 *   6. Save it as scrape.b64, then:
 *        base64 -d scrape.b64 | gunzip > tools/scrape.json
 *        python3 tools/merge_scrape.py 2026
 *
 * Concurrency: 6 is the sweet spot. The browser caps out at ~6 sockets per
 * host anyway, and pushing past it made rs.ge return 504s rather than going
 * any faster.
 */
window.RSGE = (function () {
  const TYPES = {
    "All": "", "Salary": "1", "Dividend": "2", "Interest": "3", "Property": "4",
    "Stipend": "5", "Other": "6", "Service Fee": "7", "Profit": "16",
    "Royalty": "17", "Social Tax": "18", "Lease Fee": "19", "Partnership": "20",
  };
  const MONTHS = {
    "All": "", "January": "01", "February": "02", "March": "03", "April": "04",
    "May": "05", "June": "06", "July": "07", "August": "08", "September": "09",
    "October": "10", "November": "11", "December": "12",
  };
  // Canonical brackets, matching data.js. Right-open: [lo, hi).
  const RANGES = [
    [0,100],[100,200],[200,300],[300,400],[400,500],[500,600],[600,700],
    [700,800],[800,900],[900,1000],[1000,1100],[1100,1200],[1200,2400],
    [2400,3600],[3600,4800],[4800,6000],[6000,7200],[7200,9600],[9600,12000],
    [12000,15000],[15000,20000],[20000,25000],[25000,30000],[30000,40000],
    [40000,50000],[50000,60000],[60000,70000],[70000,80000],[80000,90000],
    [90000,100000],[100000,null],
  ];
  const RIDX = new Map(RANGES.map((r, i) => [r[0] + "_" + r[1], i]));

  // Bracket labels come back as Georgian prose; the numbers in them are the
  // only part that matters. One number means the open-ended top bracket.
  function bucketOf(label) {
    const n = (label.replace(/\s/g, "").match(/\d+/g) || []).map(Number);
    const key = n.length === 1 ? n[0] + "_null" : n[0] + "_" + n[1];
    return RIDX.get(key);
  }

  const S = { done: {}, errors: {}, unmapped: [], queue: [], conc: 0,
              maxConc: 6, t0: 0, total: 0 };

  function pump() {
    while (S.conc < S.maxConc && S.queue.length) {
      const job = S.queue.shift();
      S.conc++;
      $.ajax({
        url: "/RsGe.Module/Statistics/SearchStatistics", type: "POST", timeout: 300000,
        data: { period: job.period, salaryType: job.salaryType,
                __RequestVerificationToken: $("input[name=__RequestVerificationToken]").val() },
      })
        .done(function (res) {
          const b = RANGES.map(() => [0, 0]);
          for (const row of (res && res.Statistics) || []) {
            const i = bucketOf(row.RANGE_NAME);
            if (i === undefined) { S.unmapped.push([job.key, row.RANGE_NAME]); continue; }
            b[i][0] += row.QUANTITY || 0;
            b[i][1] += row.AMOUNT || 0;
          }
          S.done[job.key] = b.map((x) => [x[0], Math.round(x[1] * 100) / 100]);
        })
        .fail(function (x, status) {
          const tries = (job.tries || 0) + 1;
          if (tries < 3) S.queue.push(Object.assign({}, job, { tries }));
          else S.errors[job.key] = status + ":" + x.status;
        })
        .always(function () { S.conc--; pump(); });
    }
  }

  return {
    start(year, months, types) {
      const ms = months || Object.keys(MONTHS);
      const ts = types || Object.keys(TYPES);
      S.done = {}; S.errors = {}; S.unmapped = []; S.queue = [];
      for (const m of ms) for (const t of ts) {
        S.queue.push({ key: m + "|" + t, period: String(year) + MONTHS[m], salaryType: TYPES[t] });
      }
      S.total = S.queue.length; S.t0 = Date.now();
      pump();
      return `queued ${S.total} queries for ${year}`;
    },
    status() {
      return { elapsed_s: Math.round((Date.now() - S.t0) / 1000),
               done: Object.keys(S.done).length, left: S.queue.length,
               inflight: S.conc, errors: S.errors, unmapped: S.unmapped };
    },
    // Drops all-zero series so the payload stays small.
    async dump() {
      const out = {};
      for (const [k, v] of Object.entries(S.done)) {
        if (v.reduce((a, r) => a + r[0], 0) === 0) continue;
        out[k] = v;
      }
      const json = JSON.stringify(out);
      const gz = new Blob([json]).stream().pipeThrough(new CompressionStream("gzip"));
      const buf = new Uint8Array(await new Response(gz).arrayBuffer());
      let bin = ""; for (let i = 0; i < buf.length; i++) bin += String.fromCharCode(buf[i]);
      const b64 = btoa(bin);
      try { await navigator.clipboard.writeText(b64); } catch (e) { /* fall through */ }
      console.log(b64);
      return `${Object.keys(out).length} series, ${json.length} bytes json, ${b64.length} chars base64 (copied to clipboard)`;
    },
    raw() { return S; },
  };
})();
