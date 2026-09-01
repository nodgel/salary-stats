# Average Income in Georgia

Interactive dashboard over the Revenue Service of Georgia's published income
statistics (rs.ge), 2016 to present. Static site — `index.html` + `app.js` +
`styles.css` + a generated `data.js`. No build step, no server.

Brackets are right-open `[lo, hi)`. Median and percentiles interpolate linearly
within a bracket; the open-ended top bracket (>₾100,000) is approximated by its
mean.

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
