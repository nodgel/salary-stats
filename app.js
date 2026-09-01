/* Georgian Pay Benchmark — UI layer.
 *
 * Plain ES2019, no build step, no network: opens from file:// as happily as
 * from GitHub Pages. All statistics live in stats.js; this file is layout,
 * SVG and event wiring.
 */
(function () {
  "use strict";

  var D = window.SALARY_DATA;
  var S = window.SalaryStats;
  if (!D || !S) { console.error("SALARY_DATA or SalaryStats missing"); return; }

  var MONTH_ORDER = ["All","January","February","March","April","May","June",
                     "July","August","September","October","November","December"];
  var SHORT = { January:"Jan", February:"Feb", March:"Mar", April:"Apr", May:"May",
                June:"Jun", July:"Jul", August:"Aug", September:"Sep",
                October:"Oct", November:"Nov", December:"Dec", All:"Year" };
  var LADDER = [10, 20, 25, 30, 40, 50, 60, 70, 75, 80, 90, 95, 99];
  var BANDS  = [25, 50, 75, 90];               // the four market lines
  var SLOT   = ["--s1", "--s2", "--s3", "--s4"];

  var $  = function (s, r) { return (r || document).querySelector(s); };
  var el = function (id) { return document.getElementById(id); };

  /* ─── Index ────────────────────────────────────────────────────────── */

  var index = new Map();
  D.records.forEach(function (r) { index.set(r.y + "|" + r.m + "|" + r.t, r); });
  var rec = function (y, m, t) { return index.get(y + "|" + m + "|" + t) || null; };

  /* ─── Formatting ───────────────────────────────────────────────────── */

  var nf = new Intl.NumberFormat("en-US");
  function gel(v)      { return "₾" + nf.format(Math.round(v)); }
  function compact(v) {
    var trim = function (s) { return s.replace(/\.0+$/, ""); };
    if (v >= 1e9) return trim((v / 1e9).toFixed(2)) + "bn";
    if (v >= 1e6) return trim((v / 1e6).toFixed(2)) + "M";
    if (v >= 1e3) return trim((v / 1e3).toFixed(1)) + "k";
    return nf.format(Math.round(v));
  }
  function pct(v, dp) { return v.toFixed(dp == null ? 1 : dp) + "%"; }
  function signed(v)  { return (v > 0 ? "+" : "") + v.toFixed(1) + "%"; }
  function ordinal(n) {
    var r = Math.round(n), s = ["th","st","nd","rd"], v = r % 100;
    return r + (s[(v - 20) % 10] || s[v] || s[0]);
  }
  function cssVar(name) {
    return getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  }

  /* ─── State ────────────────────────────────────────────────────────── */

  var state = { type: "Salary", year: null, month: null, amount: null, basis: "gross",
                views: { dist: "chart", market: "chart", decay: "chart" } };

  /* Georgia withholds a flat 20% income tax at source, so take-home is 0.8x
   * the taxable income rs.ge reports. Offers here are negotiated in ხელზე
   * terms, so the whole page can be switched onto that basis.
   *
   * A constant factor leaves percentiles, Gini and growth rates untouched —
   * only ₾ amounts move. The one thing needing real care is the input: an
   * amount typed in net mode is take-home, so it must be grossed back up
   * before it can be ranked against the data. That is what toGross() does.
   *
   * Deliberately excludes the 2% funded-pension contribution: it applies only
   * to those enrolled, so folding it in would be wrong for everyone else. */
  var NET_FACTOR = 0.8;
  function K()        { return state.basis === "net" ? NET_FACTOR : 1; }
  function toGross(a) { return a / K(); }
  function pv(record, p)   { return S.percentileValue(record.b, D.ranges, p) * K(); }
  function po(record, amt) { return S.percentileOf(record.b, D.ranges, toGross(amt)); }
  function meanOf(record)  { return S.mean(record.b) * K(); }
  function edge(v)         { return v * K(); }   // a bracket boundary, displayed

  /* Latest period that actually carries data, so the default never goes
   * stale as months are appended. */
  function latestPeriod(type) {
    var best = null;
    D.records.forEach(function (r) {
      if (r.t !== type || r.m === "All") return;
      var n = 0; r.b.forEach(function (b) { n += b[0]; });
      if (n <= 1000) return;
      if (!best || r.y > best.y ||
         (r.y === best.y && MONTH_ORDER.indexOf(r.m) > MONTH_ORDER.indexOf(best.m))) {
        best = { y: r.y, m: r.m };
      }
    });
    return best;
  }

  /* Every (year, month) pair for a type, oldest first — the x axis of the
   * time charts. */
  function timeline(type) {
    var out = [];
    D.records.forEach(function (r) {
      if (r.t !== type || r.m === "All") return;
      var n = 0; r.b.forEach(function (b) { n += b[0]; });
      if (n > 1000) out.push({ y: r.y, m: r.m, rec: r });
    });
    out.sort(function (a, b) {
      return a.y - b.y || MONTH_ORDER.indexOf(a.m) - MONTH_ORDER.indexOf(b.m);
    });
    return out;
  }

  /* ─── URL state, so a view can be bookmarked or pasted to someone ──── */

  function readHash() {
    var h = location.hash.replace(/^#/, "");
    if (!h) return;
    h.split("&").forEach(function (kv) {
      var p = kv.split("="), k = p[0], v = decodeURIComponent(p[1] || "");
      if (k === "t") state.type = v;
      else if (k === "y") state.year = +v;
      else if (k === "m") state.month = v;
      else if (k === "a") { var n = +v; if (isFinite(n) && n > 0) state.amount = n; }
      else if (k === "b" && (v === "net" || v === "gross")) state.basis = v;
    });
  }
  function writeHash() {
    var p = ["t=" + encodeURIComponent(state.type), "y=" + state.year,
             "m=" + encodeURIComponent(state.month)];
    if (state.amount) p.push("a=" + state.amount);
    if (state.basis === "net") p.push("b=net");
    history.replaceState(null, "", "#" + p.join("&"));
  }

  /* ─── SVG helpers ──────────────────────────────────────────────────── */

  var NS = "http://www.w3.org/2000/svg";
  function svgEl(tag, attrs) {
    var n = document.createElementNS(NS, tag);
    for (var k in attrs) if (attrs[k] != null) n.setAttribute(k, attrs[k]);
    return n;
  }
  function svgRoot(w, h) {
    var s = svgEl("svg", { viewBox: "0 0 " + w + " " + h, role: "img",
                           preserveAspectRatio: "xMidYMid meet" });
    return s;
  }
  /* Nice round axis ticks. */
  function ticks(min, max, count) {
    var span = max - min || 1;
    var raw = span / count;
    var mag = Math.pow(10, Math.floor(Math.log10(raw)));
    var norm = raw / mag;
    var step = (norm >= 5 ? 10 : norm >= 2 ? 5 : norm >= 1 ? 2 : 1) * mag;
    var out = [], v = Math.ceil(min / step) * step;
    for (; v <= max + 1e-9; v += step) out.push(+v.toFixed(10));
    return out;
  }

  /* Shared tooltip plumbing: one absolutely-positioned box per chart host. */
  function makeTip(host) {
    var tip = document.createElement("div");
    tip.className = "tip";
    tip.hidden = true;
    host.appendChild(tip);
    return {
      node: tip,
      show: function (html, clientX, clientY) {
        tip.innerHTML = html;
        tip.hidden = false;
        var hb = host.getBoundingClientRect(), tb = tip.getBoundingClientRect();
        var x = clientX - hb.left + 14, y = clientY - hb.top - tb.height - 12;
        if (x + tb.width > hb.width) x = clientX - hb.left - tb.width - 14;
        if (y < 0) y = clientY - hb.top + 18;
        tip.style.left = Math.max(0, x) + "px";
        tip.style.top = Math.max(0, y) + "px";
      },
      hide: function () { tip.hidden = true; },
    };
  }

  /* ─── Verdict ──────────────────────────────────────────────────────── */

  function renderVerdict(r) {
    var fig = el("verdictFigure"), say = el("verdictSay"), rail = el("verdictRail");
    if (!r) { fig.textContent = "—"; say.textContent = "No data for this slice."; rail.hidden = true; return; }

    var t = S.totals(r.b);
    if (!state.amount) {
      var med = pv(r, 50);
      fig.innerHTML = gel(med);
      say.innerHTML = "Median " + state.type.toLowerCase() + " income in <strong>" +
        state.month + " " + state.year + "</strong>, across " + compact(t.people) +
        " people. Type an amount above to place it on this distribution.";
      rail.hidden = true;
      return;
    }

    var p = po(r, state.amount);
    var above = Math.round(t.people * p / 100);
    fig.innerHTML = ordinal(p) + ' <span class="unit">percentile</span>';
    say.innerHTML = "<strong>" + gel(state.amount) + "</strong> a month sits above <strong>" +
      compact(above) + "</strong> of " + compact(t.people) + " people — the top " +
      pct(100 - p) + " of " + state.type.toLowerCase() + " earners in " +
      state.month + " " + state.year + ".";
    rail.hidden = false;
    el("railFill").style.width = p + "%";
    el("railPin").style.left = p + "%";
  }

  /* ─── Stat tiles ───────────────────────────────────────────────────── */

  function renderKpis(r, prev) {
    var host = el("kpis");
    host.innerHTML = "";
    if (!r) return;
    var t = S.totals(r.b);

    function delta(now, before) {
      if (before == null || !before) return null;
      return ((now - before) / before) * 100;
    }
    function tile(k, v, d, dLabel) {
      var n = document.createElement("div");
      n.className = "tile";
      var dh = "";
      if (d != null && isFinite(d)) {
        dh = '<div class="d ' + (d >= 0 ? "up" : "down") + '">' + signed(d) + " " + dLabel + "</div>";
      } else if (dLabel) {
        dh = '<div class="d">' + dLabel + "</div>";
      }
      n.innerHTML = '<div class="k">' + k + '</div><div class="v">' + v + "</div>" + dh;
      host.appendChild(n);
    }

    var med = pv(r, 50);
    var mn  = meanOf(r);
    var p90 = pv(r, 90);
    var was = prev ? {
      people: S.totals(prev.b).people,
      med: pv(prev, 50),
      mean: meanOf(prev),
      p90: pv(prev, 90),
    } : null;
    var yoy = prev ? "vs " + SHORT[state.month] + " " + (state.year - 1) : "no prior year";

    tile("Earners", compact(t.people), was ? delta(t.people, was.people) : null, yoy);
    tile("Median", gel(med), was ? delta(med, was.med) : null, yoy);
    tile("Mean", gel(mn), was ? delta(mn, was.mean) : null, yoy);
    tile("90th pctl", gel(p90), was ? delta(p90, was.p90) : null, yoy);
    tile("Top 10% take", pct(S.topShare(r.b, 10)), null, "of all income");
    tile("Gini", S.gini(r.b).toFixed(3), null, "0 = equal, 1 = one earner");
  }

  /* ─── Percentile ladder ────────────────────────────────────────────── */

  function renderLadder(r, prev) {
    var body = $("#ladder tbody");
    body.innerHTML = "";
    el("ladderPeriod").textContent = state.month + " " + state.year;
    if (!r) return;

    var vals = LADDER.map(function (p) { return pv(r, p); });
    var hitP = state.amount ? po(r, state.amount) : null;

    /* Mark the rung the entered amount actually clears, so the eye lands on
     * the right row rather than the nearest label. */
    var hitRow = -1;
    if (hitP != null) {
      for (var i = 0; i < LADDER.length; i++) if (LADDER[i] <= hitP) hitRow = i;
    }

    LADDER.forEach(function (p, i) {
      var tr = document.createElement("tr");
      if (i === hitRow) tr.className = "hit";
      var d = null;
      if (prev) {
        var before = pv(prev, p);
        if (before) d = ((vals[i] - before) / before) * 100;
      }
      tr.innerHTML =
        "<td>p" + p + (p === 50 ? " · median" : "") + "</td>" +
        "<td>" + gel(vals[i]) + "</td>" +
        "<td>" + (d == null ? '<span style="color:var(--ink-mute)">—</span>'
                            : '<span class="delta ' + (d >= 0 ? "up" : "down") + '">' + signed(d) + "</span>") + "</td>";
      body.appendChild(tr);
    });
  }

  /* ─── Distribution ─────────────────────────────────────────────────── */

  function bracketLabel(i) {
    var r = D.ranges[i];
    if (r.hi == null) return "₾" + compact(edge(r.lo)) + "+";
    return "₾" + compact(edge(r.lo)) + "–" + compact(edge(r.hi));
  }

  /* A cumulative curve, not a histogram.
   *
   * rs.ge brackets are ₾100 wide at the bottom and ₾1,200-and-wider at the
   * top, so a bar per bracket makes the wide brackets tower over the narrow
   * ones — a picture of the bin widths, not of the distribution. The
   * cumulative share is immune to that: it is read at bracket *edges*, where
   * the value is exact, and it answers the question this tool exists for -
   * what share of the market a given amount clears. Raw per-bracket counts
   * stay one click away in the table view. */
  function renderDist(r) {
    var host = el("distChart"), tbl = el("distTable");
    host.innerHTML = ""; tbl.innerHTML = "";
    if (!r) return;

    var total = S.totals(r.b).people;
    if (!total) return;

    // cumulative share at each closed bracket edge
    var pts = [], cum = 0;
    for (var i = 0; i < r.b.length; i++) {
      cum += r.b[i][0];
      var rg = D.ranges[i];
      if (rg.hi == null) break;
      pts.push({ x: edge(rg.hi), y: (cum / total) * 100 });
    }
    var tailShare = 100 - pts[pts.length - 1].y;

    var W = 640, H = 320, ml = 42, mr = 34, mt = 14, mb = 46;
    var iw = W - ml - mr, ih = H - mt - mb;
    var X0 = edge(100), X1 = edge(100000);          // log domain, in display basis
    var lg = function (v) { return Math.log10(Math.max(X0, Math.min(X1, v))); };
    var x = function (v) { return ml + ((lg(v) - lg(X0)) / (lg(X1) - lg(X0))) * iw; };
    var y = function (v) { return mt + ih - (v / 100) * ih; };
    var color = cssVar("--s1");

    var svg = svgRoot(W, H);
    svg.setAttribute("aria-label",
      "Cumulative share of earners by monthly income, " + state.month + " " + state.year);

    [0, 25, 50, 75, 100].forEach(function (v) {
      svg.appendChild(svgEl("line", { class: "gridline", x1: ml, x2: ml + iw, y1: y(v), y2: y(v) }));
      var tx = svgEl("text", { class: "tick", x: ml - 7, y: y(v) + 3.5, "text-anchor": "end" });
      tx.textContent = "p" + v;
      svg.appendChild(tx);
    });
    var xTicks = [];
    for (var ex = 1; ex <= 6; ex++) {
      [1, 3].forEach(function (mant) {
        var tv = mant * Math.pow(10, ex);
        if (tv >= X0 && tv <= X1) xTicks.push(tv);
      });
    }
    xTicks.forEach(function (v) {
      svg.appendChild(svgEl("line", { class: "gridline", x1: x(v), x2: x(v), y1: mt, y2: mt + ih }));
      var tx = svgEl("text", { class: "tick", x: x(v), y: mt + ih + 15, "text-anchor": "middle" });
      tx.textContent = "₾" + compact(v);
      svg.appendChild(tx);
    });
    svg.appendChild(svgEl("line", { class: "axisline", x1: ml, x2: ml + iw, y1: mt + ih, y2: mt + ih }));
    var at = svgEl("text", { class: "axis-title", x: ml, y: H - 4 });
    at.textContent = "monthly income, ₾ (log scale)";
    svg.appendChild(at);

    var line = pts.map(function (p, i) {
      return (i ? "L" : "M") + x(p.x).toFixed(1) + " " + y(p.y).toFixed(1);
    }).join(" ");
    svg.appendChild(svgEl("path", {
      d: "M " + x(pts[0].x) + " " + y(0) + " " + line.slice(1) +
         " L " + x(pts[pts.length - 1].x) + " " + y(0) + " Z",
      fill: color, opacity: 0.10 }));
    svg.appendChild(svgEl("path", { class: "series-line", d: line, stroke: color }));

    // the entered amount, read off the curve
    if (state.amount) {
      var p = po(r, state.amount);
      var mx = x(state.amount), my = y(p);
      svg.appendChild(svgEl("line", { class: "marker-rule", x1: mx, x2: mx, y1: my, y2: mt + ih }));
      svg.appendChild(svgEl("line", { class: "marker-rule", x1: ml, x2: mx, y1: my, y2: my }));
      svg.appendChild(svgEl("circle", { cx: mx, cy: my, r: 5, fill: cssVar("--ink"),
                                        stroke: cssVar("--surface"), "stroke-width": 2 }));
      var lbl = gel(state.amount) + " · " + ordinal(p);
      var tw = lbl.length * 6.1 + 12;
      var lx = Math.min(mx + 9, ml + iw - tw);
      svg.appendChild(svgEl("rect", { x: lx, y: my - 22, width: tw, height: 17, rx: 4, fill: cssVar("--ink") }));
      var lt = svgEl("text", { class: "marker-tag", x: lx + 6, y: my - 10 });
      lt.textContent = lbl;
      svg.appendChild(lt);
    }

    host.appendChild(svg);

    // scrub anywhere to read the curve
    var tip = makeTip(host);
    var cross = svgEl("line", { class: "axisline", x1: 0, x2: 0, y1: mt, y2: mt + ih, opacity: 0 });
    svg.appendChild(cross);
    var dot = svgEl("circle", { r: 4.5, fill: color, stroke: cssVar("--surface"), "stroke-width": 2, opacity: 0 });
    svg.appendChild(dot);
    var hit = svgEl("rect", { x: ml, y: mt, width: iw, height: ih, fill: "transparent", style: "cursor:crosshair" });
    svg.appendChild(hit);
    hit.addEventListener("mousemove", function (e) {
      var sp = svg.createSVGPoint(); sp.x = e.clientX; sp.y = e.clientY;
      var loc = sp.matrixTransform(svg.getScreenCTM().inverse());
      var frac = Math.max(0, Math.min(1, (loc.x - ml) / iw));
      var amt = Math.pow(10, lg(X0) + frac * (lg(X1) - lg(X0)));
      var pp = po(r, amt);
      cross.setAttribute("x1", x(amt)); cross.setAttribute("x2", x(amt)); cross.setAttribute("opacity", 1);
      dot.setAttribute("cx", x(amt)); dot.setAttribute("cy", y(pp)); dot.setAttribute("opacity", 1);
      tip.show('<div class="tip-h">' + gel(amt) + " a month</div>" +
        '<div class="tip-r"><i style="background:' + color + '"></i><span>ranks at</span><b>' + ordinal(pp) + "</b></div>" +
        '<div class="tip-r"><span>people below</span><b>' + compact(total * pp / 100) + "</b></div>" +
        '<div class="tip-r"><span>people above</span><b>' + compact(total * (100 - pp) / 100) + "</b></div>",
        e.clientX, e.clientY);
    });
    hit.addEventListener("mouseleave", function () {
      tip.hide(); cross.setAttribute("opacity", 0); dot.setAttribute("opacity", 0);
    });

    el("distTail").textContent =
      "Read up from an amount to get its rank. The curve stops at " + gel(X1) +
      " because rs.ge's top bracket is open-ended — " +
      pct(tailShare, 2) + " of earners (" + compact(total * tailShare / 100) +
      " people) sit above it. Per-bracket counts are in the table view.";

    var running = 0;
    var rows = r.b.map(function (b, i) {
      running += b[0];
      return "<tr><td>" + bracketLabel(i) + "</td><td>" + nf.format(b[0]) + "</td><td>" +
             pct(b[0] / total * 100, 2) + "</td><td>" + pct(running / total * 100, 2) + "</td><td>" +
             (b[0] ? gel(edge(b[1] / b[0])) : "—") + "</td></tr>";
    }).join("");
    tbl.innerHTML = "<table><thead><tr><th>Bracket</th><th>Earners</th><th>Share</th>" +
      "<th>Cumulative</th><th>Mean</th></tr></thead><tbody>" + rows + "</tbody></table>";
  }

  /* ─── Market over time ─────────────────────────────────────────────── */

  function renderMarket() {
    var host = el("marketChart"), tbl = el("marketTable"), legend = el("marketLegend");
    host.innerHTML = ""; tbl.innerHTML = ""; legend.innerHTML = "";

    var tl = timeline(state.type);
    el("marketFoot").textContent =
      "Bonus months run high — March, July and December carry the spikes. " +
      tl.length + " months of " + state.type.toLowerCase() + " data.";
    if (tl.length < 2) { host.innerHTML = '<p style="color:var(--ink-mute)">Not enough periods for a trend.</p>'; return; }

    var series = BANDS.map(function (p, i) {
      return {
        p: p, label: "p" + p + (p === 50 ? " (median)" : ""),
        color: cssVar(SLOT[i]),
        vals: tl.map(function (pt) { return pv(pt.rec, p); }),
      };
    });

    var W = 900, H = 320, ml = 52, mr = 62, mt = 14, mb = 34;
    var iw = W - ml - mr, ih = H - mt - mb;
    var maxV = 0;
    series.forEach(function (s) { s.vals.forEach(function (v) { if (v > maxV) maxV = v; }); });
    var x = function (i) { return ml + (i / (tl.length - 1)) * iw; };
    var y = function (v) { return mt + ih - (v / maxV) * ih; };

    var svg = svgRoot(W, H);
    svg.setAttribute("aria-label", "Percentile pay by month, " + state.type);

    ticks(0, maxV, 5).forEach(function (v) {
      svg.appendChild(svgEl("line", { class: "gridline", x1: ml, x2: ml + iw, y1: y(v), y2: y(v) }));
      var tx = svgEl("text", { class: "tick", x: ml - 7, y: y(v) + 3.5, "text-anchor": "end" });
      tx.textContent = "₾" + compact(v);
      svg.appendChild(tx);
    });

    // one tick per year boundary
    var seenYear = {};
    tl.forEach(function (pt, i) {
      if (seenYear[pt.y]) return;
      seenYear[pt.y] = true;
      svg.appendChild(svgEl("line", { class: "gridline", x1: x(i), x2: x(i), y1: mt, y2: mt + ih }));
      var tx = svgEl("text", { class: "tick", x: x(i), y: mt + ih + 15, "text-anchor": "middle" });
      tx.textContent = pt.y;
      svg.appendChild(tx);
    });
    svg.appendChild(svgEl("line", { class: "axisline", x1: ml, x2: ml + iw, y1: mt + ih, y2: mt + ih }));

    series.forEach(function (s) {
      var d = s.vals.map(function (v, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
      svg.appendChild(svgEl("path", { class: "series-line", d: d, stroke: s.color }));
      // direct label at the endpoint — mandatory once four series share a plot
      var last = s.vals[s.vals.length - 1];
      var lt = svgEl("text", { class: "endlabel", x: ml + iw + 7, y: y(last) + 4, fill: s.color });
      lt.textContent = "p" + s.p;
      svg.appendChild(lt);
    });

    // legend (always present for >= 2 series)
    series.forEach(function (s) {
      var sp = document.createElement("span");
      sp.innerHTML = '<i style="background:' + s.color + '"></i>' + s.label;
      legend.appendChild(sp);
    });

    // crosshair + tooltip
    var tip = makeTip(host);
    var cross = svgEl("line", { class: "axisline", x1: 0, x2: 0, y1: mt, y2: mt + ih, opacity: 0 });
    svg.appendChild(cross);
    var dots = series.map(function (s) {
      var c = svgEl("circle", { r: 4.5, fill: s.color, stroke: cssVar("--surface"), "stroke-width": 2, opacity: 0 });
      svg.appendChild(c); return c;
    });
    var hit = svgEl("rect", { x: ml, y: mt, width: iw, height: ih, fill: "transparent", style: "cursor:crosshair" });
    svg.appendChild(hit);
    hit.addEventListener("mousemove", function (e) {
      var pt = svg.createSVGPoint(); pt.x = e.clientX; pt.y = e.clientY;
      var loc = pt.matrixTransform(svg.getScreenCTM().inverse());
      var i = Math.round(((loc.x - ml) / iw) * (tl.length - 1));
      i = Math.max(0, Math.min(tl.length - 1, i));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", 1);
      var rows = "";
      series.forEach(function (s, k) {
        dots[k].setAttribute("cx", x(i)); dots[k].setAttribute("cy", y(s.vals[i])); dots[k].setAttribute("opacity", 1);
        rows += '<div class="tip-r"><i style="background:' + s.color + '"></i><span>p' + s.p + "</span><b>" + gel(s.vals[i]) + "</b></div>";
      });
      tip.show('<div class="tip-h">' + SHORT[tl[i].m] + " " + tl[i].y + "</div>" + rows, e.clientX, e.clientY);
    });
    hit.addEventListener("mouseleave", function () {
      tip.hide(); cross.setAttribute("opacity", 0);
      dots.forEach(function (d) { d.setAttribute("opacity", 0); });
    });

    host.appendChild(svg);

    var rows = tl.map(function (pt, i) {
      return "<tr><td>" + SHORT[pt.m] + " " + pt.y + "</td>" +
        series.map(function (s) { return "<td>" + gel(s.vals[i]) + "</td>"; }).join("") + "</tr>";
    }).reverse().join("");
    tbl.innerHTML = "<table><thead><tr><th>Month</th>" +
      series.map(function (s) { return "<th>p" + s.p + "</th>"; }).join("") +
      "</tr></thead><tbody>" + rows + "</tbody></table>";
  }

  /* ─── Rank of a fixed amount over time ─────────────────────────────── */

  function renderDecay() {
    var card = el("decayCard");
    if (!state.amount) { card.hidden = true; return; }
    card.hidden = false;

    var host = el("decayChart"), tbl = el("decayTable");
    host.innerHTML = ""; tbl.innerHTML = "";
    var tl = timeline(state.type);
    if (tl.length < 2) return;

    var vals = tl.map(function (pt) { return po(pt.rec, state.amount); });
    var first = vals[0], last = vals[vals.length - 1];
    el("decayNote").textContent = gel(state.amount) + " · " + ordinal(first) + " in " +
      SHORT[tl[0].m] + " " + tl[0].y + " → " + ordinal(last) + " today";

    var W = 900, H = 220, ml = 52, mr = 62, mt = 14, mb = 34;
    var iw = W - ml - mr, ih = H - mt - mb;
    var x = function (i) { return ml + (i / (tl.length - 1)) * iw; };
    var y = function (v) { return mt + ih - (v / 100) * ih; };
    var color = cssVar("--s1");

    var svg = svgRoot(W, H);
    svg.setAttribute("aria-label", "Percentile rank of " + gel(state.amount) + " over time");

    [0, 25, 50, 75, 100].forEach(function (v) {
      svg.appendChild(svgEl("line", { class: "gridline", x1: ml, x2: ml + iw, y1: y(v), y2: y(v) }));
      var tx = svgEl("text", { class: "tick", x: ml - 7, y: y(v) + 3.5, "text-anchor": "end" });
      tx.textContent = "p" + v;
      svg.appendChild(tx);
    });
    var seen = {};
    tl.forEach(function (pt, i) {
      if (seen[pt.y]) return; seen[pt.y] = true;
      var tx = svgEl("text", { class: "tick", x: x(i), y: mt + ih + 15, "text-anchor": "middle" });
      tx.textContent = pt.y;
      svg.appendChild(tx);
    });
    svg.appendChild(svgEl("line", { class: "axisline", x1: ml, x2: ml + iw, y1: mt + ih, y2: mt + ih }));

    // single series — emphasis, no legend needed; the title names it
    var area = "M " + x(0) + " " + y(0) +
      vals.map(function (v, i) { return " L " + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join("") +
      " L " + x(vals.length - 1) + " " + y(0) + " Z";
    svg.appendChild(svgEl("path", { d: area, fill: color, opacity: 0.10 }));
    var d = vals.map(function (v, i) { return (i ? "L" : "M") + x(i).toFixed(1) + " " + y(v).toFixed(1); }).join(" ");
    svg.appendChild(svgEl("path", { class: "series-line", d: d, stroke: color }));
    var lt = svgEl("text", { class: "endlabel", x: ml + iw + 7, y: y(last) + 4, fill: color });
    lt.textContent = ordinal(last);
    svg.appendChild(lt);

    var tip = makeTip(host);
    var cross = svgEl("line", { class: "axisline", x1: 0, x2: 0, y1: mt, y2: mt + ih, opacity: 0 });
    svg.appendChild(cross);
    var dot = svgEl("circle", { r: 4.5, fill: color, stroke: cssVar("--surface"), "stroke-width": 2, opacity: 0 });
    svg.appendChild(dot);
    var hit = svgEl("rect", { x: ml, y: mt, width: iw, height: ih, fill: "transparent", style: "cursor:crosshair" });
    svg.appendChild(hit);
    hit.addEventListener("mousemove", function (e) {
      var p = svg.createSVGPoint(); p.x = e.clientX; p.y = e.clientY;
      var loc = p.matrixTransform(svg.getScreenCTM().inverse());
      var i = Math.max(0, Math.min(tl.length - 1, Math.round(((loc.x - ml) / iw) * (tl.length - 1))));
      cross.setAttribute("x1", x(i)); cross.setAttribute("x2", x(i)); cross.setAttribute("opacity", 1);
      dot.setAttribute("cx", x(i)); dot.setAttribute("cy", y(vals[i])); dot.setAttribute("opacity", 1);
      tip.show('<div class="tip-h">' + SHORT[tl[i].m] + " " + tl[i].y + "</div>" +
        '<div class="tip-r"><i style="background:' + color + '"></i><span>rank</span><b>' + ordinal(vals[i]) + "</b></div>" +
        '<div class="tip-r"><span>median then</span><b>' + gel(pv(tl[i].rec, 50)) + "</b></div>",
        e.clientX, e.clientY);
    });
    hit.addEventListener("mouseleave", function () {
      tip.hide(); cross.setAttribute("opacity", 0); dot.setAttribute("opacity", 0);
    });

    host.appendChild(svg);

    tbl.innerHTML = "<table><thead><tr><th>Month</th><th>Rank</th><th>Median</th></tr></thead><tbody>" +
      tl.map(function (pt, i) {
        return "<tr><td>" + SHORT[pt.m] + " " + pt.y + "</td><td>" + ordinal(vals[i]) +
               "</td><td>" + gel(pv(pt.rec, 50)) + "</td></tr>";
      }).reverse().join("") + "</tbody></table>";
  }

  /* ─── Filters ──────────────────────────────────────────────────────── */

  function fill(sel, items, current) {
    sel.innerHTML = "";
    items.forEach(function (v) {
      var o = document.createElement("option");
      o.value = v; o.textContent = v;
      if (String(v) === String(current)) o.selected = true;
      sel.appendChild(o);
    });
  }

  function refreshFilters() {
    fill(el("fType"), D.types, state.type);

    var years = [];
    D.records.forEach(function (r) { if (r.t === state.type && years.indexOf(r.y) < 0) years.push(r.y); });
    years.sort(function (a, b) { return b - a; });
    if (years.indexOf(state.year) < 0) state.year = years[0];
    fill(el("fYear"), years, state.year);

    var months = MONTH_ORDER.filter(function (m) { return !!rec(state.year, m, state.type); });
    if (months.indexOf(state.month) < 0) {
      state.month = months.indexOf("All") >= 0 && months.length === 1 ? "All"
                  : months.filter(function (m) { return m !== "All"; }).pop() || months[0];
    }
    fill(el("fMonth"), months, state.month);
  }

  /* ─── Render ───────────────────────────────────────────────────────── */

  function render() {
    refreshFilters();
    el("fBasis").value = state.basis;
    el("basisNote").textContent = state.basis === "net"
      ? "Take-home basis — gross × 0.8, before any pension contribution."
      : "Gross basis — taxable income, before the 20% tax withheld at source.";
    var r = rec(state.year, state.month, state.type);
    var prev = rec(state.year - 1, state.month, state.type);
    renderVerdict(r);
    renderKpis(r, prev);
    renderLadder(r, prev);
    renderDist(r);
    renderMarket();
    renderDecay();
    writeHash();
  }

  /* ─── Wiring ───────────────────────────────────────────────────────── */

  function parseAmount(s) {
    var raw = String(s).trim();
    if (/^-/.test(raw)) return null;          // don't silently drop the sign
    var n = parseFloat(raw.replace(/[^\d.]/g, ""));
    return isFinite(n) && n > 0 ? n : null;
  }

  el("fType").addEventListener("change", function (e) { state.type = e.target.value; render(); });
  el("fYear").addEventListener("change", function (e) { state.year = +e.target.value; render(); });
  el("fMonth").addEventListener("change", function (e) { state.month = e.target.value; render(); });
  el("fBasis").addEventListener("change", function (e) { state.basis = e.target.value; render(); });

  var amountTimer = null;
  el("fAmount").addEventListener("input", function (e) {
    clearTimeout(amountTimer);
    var v = parseAmount(e.target.value);
    amountTimer = setTimeout(function () { state.amount = v; render(); }, 160);
  });

  document.querySelectorAll(".seg button").forEach(function (b) {
    b.addEventListener("click", function () {
      var target = b.dataset.target, view = b.dataset.view;
      state.views[target] = view;
      document.querySelectorAll('.seg button[data-target="' + target + '"]').forEach(function (o) {
        o.setAttribute("aria-pressed", String(o.dataset.view === view));
      });
      var chart = el(target + "Chart"), table = el(target + "Table");
      chart.hidden = view !== "chart";
      table.hidden = view !== "table";
    });
  });

  el("themeBtn").addEventListener("click", function () {
    var root = document.documentElement;
    var isDark = root.getAttribute("data-theme") === "dark" ||
      (!root.getAttribute("data-theme") && matchMedia("(prefers-color-scheme: dark)").matches);
    root.setAttribute("data-theme", isDark ? "light" : "dark");
    try { localStorage.setItem("gpb-theme", isDark ? "light" : "dark"); } catch (err) { /* private mode */ }
    render();   // charts read their colours from CSS variables at draw time
  });

  /* ─── Boot ─────────────────────────────────────────────────────────── */

  try {
    var saved = localStorage.getItem("gpb-theme");
    if (saved) document.documentElement.setAttribute("data-theme", saved);
  } catch (err) { /* private mode — fall through to OS preference */ }

  if (D.types.indexOf(state.type) < 0) state.type = D.types[0];
  readHash();
  // A hand-edited or stale URL must not be able to wedge the page: re-check
  // the type it asked for, and only then choose a default period for it.
  if (D.types.indexOf(state.type) < 0) state.type = "Salary";
  if (D.types.indexOf(state.type) < 0) state.type = D.types[0];
  // Keep as much of the requested period as is actually available: a valid
  // year with an unpublished month keeps the year and lets the month fall
  // back; only an unknown year sends us to the latest period.
  var yearExists = D.records.some(function (r) { return r.t === state.type && r.y === state.year; });
  if (!yearExists) {
    var lp = latestPeriod(state.type);
    if (lp) { state.year = lp.y; state.month = lp.m; }
  }
  if (state.amount) el("fAmount").value = nf.format(state.amount);
  el("latestYear").textContent = D.years[D.years.length - 1];

  render();

  var resizeTimer = null;
  addEventListener("resize", function () {
    clearTimeout(resizeTimer);
    resizeTimer = setTimeout(render, 180);
  });
})();
