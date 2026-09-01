# Georgian Pay Benchmark

Place a monthly salary against the Georgian market: what percentile it clears,
what each rung of the market costs, how fast those rungs are moving, and how far
a fixed amount has slid down the ranking since 2016. Built on the Revenue Service
of Georgia's published income statistics (rs.ge).

Static site, no build step, no network calls, no dependencies — it opens by
double-clicking `index.html` as readily as it serves from GitHub Pages.

| File | What it is |
|---|---|
| `index.html` | structure |
| `styles.css` | design system (light default, dark via OS setting or the toggle) |
| `stats.js` | the statistics — pure, no DOM, unit-tested |
| `app.js` | layout, SVG charts, event wiring |
| `data.js` | **generated** — do not hand-edit |

State lives in the URL hash (`#t=Salary&y=2026&m=July&a=3500`), so a particular
view can be bookmarked or pasted to someone.

## Reading the numbers

Brackets are right-open `[lo, hi)`. Percentiles interpolate linearly within a
bracket, which assumes people are spread evenly inside it — close to true in the
₾100-wide low brackets, rougher in the ₾1,200-and-wider upper ones. The top
bracket (≥ ₾100,000) is open-ended and is approximated by its own mean.

Bonuses land in specific months, so March, July and December run high. A single
month is a slice, not a run rate; compare like-for-like against the same month a
year earlier.

The distribution panel plots the **cumulative** share rather than a histogram on
purpose. Bracket widths vary by more than an order of magnitude, so a bar per
bracket draws the bin widths rather than the distribution — the ₾1,200–2,400
bracket towers over its ₾100-wide neighbours for no reason but its width. The
cumulative curve is read at bracket edges, where the value is exact.

## Tests

```sh
node tools/stats.test.mjs
```

Checks the percentile/mean/Gini implementation against independently computed
values, verifies `percentileOf(percentileValue(p)) == p`, and asserts
monotonicity across every record in `data.js`.

## Adding a new period

`data.js` is generated — don't hand-edit it.

rs.ge has no bulk export for this dataset, only a slow same-origin POST behind
the statistics form, so the fetch runs in the browser and the merge runs
locally:

1. Open <https://rs.ge> (the სტატისტიკა / statistics page).
2. Paste `tools/scrape_rsge.js` into the DevTools console.
3. `RSGE.start(2026)` — queues every month × income type for that year.
4. `RSGE.status()` — poll until `left` is 0. Budget real time: a single query
   takes one to four minutes, and the whole year is roughly 40 minutes.
5. `RSGE.dump()` — gzip + base64, copied to the clipboard.
6. Save that as `scrape.b64` and merge:

   ```sh
   base64 -d scrape.b64 | gunzip > tools/scrape.json
   python3 tools/merge_scrape.py 2026
   ```

`merge_scrape.py` replaces the whole year, so a month rs.ge has since restated
gets corrected rather than duplicated, and re-running it changes nothing.

Two things it handles that are easy to get wrong by hand:

- **Unpublished months.** rs.ge answers for a month it hasn't published yet, but
  returns a near-empty result. Those rows are dropped (a month counts as
  published only once its Salary series clears 100,000 people). Without this
  check they land in `data.js` as real months carrying a couple of dozen people
  and wreck every average — which is exactly what had happened to April, May,
  October and December 2026.
- **The `All` income type.** It is the exact sum of the individual types, to the
  cent, verified against every month rs.ge served both for. If a query for
  `<Month>|All` fails, it's derived instead of re-fetched.

`preprocess.py` is the original one-off importer for the hand-downloaded CSVs
and is kept only for reference — its `DATA_DIR` points at a local folder that
no longer exists. Use the flow above.

## Coverage

rs.ge publishes about a month in arrears, so the current year always trails.
`tools/scrape.json` holds the most recent scrape for reference.
