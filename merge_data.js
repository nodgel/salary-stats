#!/usr/bin/env node
/**
 * Merges downloaded salary stats JSON into data.js.
 *
 * Usage:
 *   node merge_data.js salary_stats_missing.json
 *
 * Input JSON format (from fetch_missing_data.js):
 *   [{ year, month, type, buckets: [[count, income], ...] }, ...]
 *   where month is "08", type is "1" (or "" for All)
 *
 * Writes updated data.js in place.
 */

const fs = require('fs');
const path = require('path');

const MONTH_NAMES = {
  '00': 'All', '01': 'January', '02': 'February', '03': 'March',
  '04': 'April', '05': 'May', '06': 'June', '07': 'July',
  '08': 'August', '09': 'September', '10': 'October',
  '11': 'November', '12': 'December',
};
const TYPE_NAMES = {
  '':   'All',      '1':  'Salary',    '2':  'Dividend',  '3':  'Interest',
  '4':  'Property', '5':  'Stipend',   '6':  'Other',     '7':  'Service Fee',
  '16': 'Profit',   '17': 'Royalty',   '18': 'Social Tax','19': 'Lease Fee',
  '20': 'Partnership',
};

const inputFile = process.argv[2];
if (!inputFile) {
  console.error('Usage: node merge_data.js <salary_stats_missing.json>');
  process.exit(1);
}

const inputPath = path.resolve(inputFile);
if (!fs.existsSync(inputPath)) {
  console.error('File not found:', inputPath);
  process.exit(1);
}

const newData = JSON.parse(fs.readFileSync(inputPath, 'utf8'));
console.log(`Loaded ${newData.length} records from ${inputFile}`);

// Identify which (year, month) combinations are in the new data
const newKeys = new Set(newData.map(r => `${r.year}|${MONTH_NAMES[r.month]}`));
console.log('New (year, month) combinations:', [...newKeys]);

// Read and parse data.js
const dataJsPath = path.join(__dirname, 'data.js');
const dataJsContent = fs.readFileSync(dataJsPath, 'utf8');
const match = dataJsContent.match(/^\/\/ Auto-generated.*\nwindow\.SALARY_DATA = ([\s\S]+);?\s*$/);
if (!match) {
  console.error('Could not parse data.js – unexpected format');
  process.exit(1);
}
const salaryData = JSON.parse(match[1].replace(/;?\s*$/, ''));
console.log(`Existing records: ${salaryData.records.length}`);

// Remove records for affected (year, month) combinations
const affectedYears = new Set(newData.map(r => r.year));
const removedKeys = new Set();
salaryData.records = salaryData.records.filter(r => {
  const key = `${r.y}|${r.m}`;
  if (newKeys.has(key)) {
    removedKeys.add(key);
    return false;
  }
  return true;
});
console.log(`Removed ${removedKeys.size > 0 ? removedKeys.size + ' old keys' : '0 existing records'}`);

// Build new records
const added = [];
for (const { year, month, type, buckets } of newData) {
  const monthName = MONTH_NAMES[month];
  const typeName = TYPE_NAMES[type];
  if (!monthName) { console.warn('Unknown month:', month); continue; }
  if (typeName === undefined) { console.warn('Unknown type:', type); continue; }
  if (!buckets || buckets.length === 0) continue;
  added.push({ y: year, m: monthName, t: typeName, b: buckets });
}
console.log(`Adding ${added.length} new records`);

// Merge and sort
salaryData.records.push(...added);

// Sort by year, month order, type order
const MONTH_ORDER = Object.values(MONTH_NAMES);
const TYPE_ORDER = Object.values(TYPE_NAMES);
salaryData.records.sort((a, b) => {
  if (a.y !== b.y) return a.y - b.y;
  const mi = MONTH_ORDER.indexOf(a.m) - MONTH_ORDER.indexOf(b.m);
  if (mi !== 0) return mi;
  return TYPE_ORDER.indexOf(a.t) - TYPE_ORDER.indexOf(b.t);
});

// Update years list to include any new years
for (const { year } of newData) {
  if (!salaryData.years.includes(year)) salaryData.years.push(year);
}
salaryData.years.sort();

// Write updated data.js
const output = `// Auto-generated. Do not edit by hand.\nwindow.SALARY_DATA = ${JSON.stringify(salaryData)};\n`;
fs.writeFileSync(dataJsPath, output, 'utf8');
console.log(`Written data.js (${(output.length / 1024).toFixed(0)} KB, ${salaryData.records.length} total records)`);
