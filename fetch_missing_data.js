/**
 * Run this script in the browser console while on https://rs.ge/statistics
 * It fetches the missing months' data and downloads a JSON file you can
 * then drop into the repo for processing with merge_data.js
 *
 * Usage:
 *   1. Open https://rs.ge/statistics in your browser
 *   2. Open DevTools console (F12 → Console)
 *   3. Paste this entire script and press Enter
 *   4. Wait ~2 minutes for all 65 requests to complete
 *   5. A file "salary_stats_missing.json" will download automatically
 *   6. Put that file in the salary-stats repo folder and run:
 *        node merge_data.js salary_stats_missing.json
 */
(async function fetchMissingStats() {
  const CSRF = document.querySelector('input[name=__RequestVerificationToken]')?.value;
  if (!CSRF) { alert('CSRF token not found – make sure you are on rs.ge/statistics'); return; }

  const TYPES = ['', '1', '2', '3', '4', '5', '6', '7', '16', '17', '18', '19', '20'];
  const TYPE_NAMES = {
    '': 'All', '1': 'Salary', '2': 'Dividend', '3': 'Interest',
    '4': 'Property', '5': 'Stipend', '6': 'Other', '7': 'Service Fee',
    '16': 'Profit', '17': 'Royalty', '18': 'Social Tax', '19': 'Lease Fee', '20': 'Partnership',
  };
  const MONTHS_TO_FETCH = ['08', '09', '10', '11']; // Aug-Nov 2026 (add months as they become available)
  const YEAR = 2026;

  const combos = [];
  // Monthly
  for (const m of MONTHS_TO_FETCH) {
    for (const t of TYPES) combos.push({ period: String(YEAR) + m, year: YEAR, month: m, type: t });
  }
  // Annual aggregate (period = just the year for SearchStatistics)
  for (const t of TYPES) combos.push({ period: String(YEAR), year: YEAR, month: '00', type: t });

  const results = [];
  let ok = 0, empty = 0, failed = 0;
  console.log(`Fetching ${combos.length} combinations...`);

  for (const { period, year, month, type } of combos) {
    const label = `${year}/${month} type=${TYPE_NAMES[type] || type}`;
    try {
      const res = await fetch('/RsGe.Module/Statistics/SearchStatistics', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `period=${encodeURIComponent(period)}&salaryType=${encodeURIComponent(type)}&__RequestVerificationToken=${encodeURIComponent(CSRF)}`,
      });
      if (!res.ok) { console.warn('HTTP', res.status, label); failed++; }
      else {
        const data = await res.json();
        if (data.Statistics && data.Statistics.length > 0) {
          results.push({
            year, month, type,
            buckets: data.Statistics.map(s => [s.QUANTITY, s.AMOUNT]),
          });
          ok++;
          console.log(`✓ ${label} (${data.Statistics.length} brackets)`);
        } else {
          console.log(`– ${label} (no data yet)`);
          empty++;
        }
      }
    } catch (e) {
      console.error(`✗ ${label}: ${e.message}`);
      failed++;
    }
    // Small delay to avoid hammering the server
    await new Promise(r => setTimeout(r, 800));
  }

  console.log(`Done: ${ok} fetched, ${empty} empty, ${failed} failed`);

  if (results.length === 0) { alert('No data fetched – check console for errors'); return; }

  const blob = new Blob([JSON.stringify(results, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'salary_stats_missing.json';
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  URL.revokeObjectURL(url);
  console.log(`Downloaded salary_stats_missing.json with ${results.length} records`);
})();
