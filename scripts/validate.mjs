// Validates public/prospects.json before every build. A bad file fails the
// build, so Render keeps serving the last good deploy.
import { readFileSync, writeFileSync } from 'node:fs';

const file = new URL('../public/prospects.json', import.meta.url);
let data;
try {
  data = JSON.parse(readFileSync(file, 'utf8'));
} catch (e) {
  console.error('prospects.json is not valid JSON:', e.message);
  process.exit(1);
}
if (!Array.isArray(data)) { console.error('prospects.json must be an array'); process.exit(1); }

const required = ['name', 'handle', 'profile_url', 'followers', 'category_id', 'category', 'chain',
  'website', 'last_post_date', 'engagement', 'why_low_engagement', 'building_evidence', 'founder',
  'contact_route', 'why_potential_client'];
const errors = [];
const seen = new Set();
data.forEach((p, i) => {
  const id = p && p.handle ? p.handle : `#${i}`;
  for (const k of required) if (p[k] === undefined || p[k] === null) errors.push(`${id}: missing "${k}"`);
  if (typeof p.followers !== 'number') errors.push(`${id}: followers must be a number`);
  if (!Array.isArray(p.engagement)) errors.push(`${id}: engagement must be an array`);
  const h = String(p.handle || '').toLowerCase();
  if (seen.has(h)) errors.push(`${id}: duplicate handle`);
  seen.add(h);
});
if (errors.length) { console.error(errors.join('\n')); process.exit(1); }

writeFileSync(new URL('../public/meta.json', import.meta.url),
  JSON.stringify({ built_at: new Date().toISOString(), count: data.length }));
console.log(`prospects.json OK: ${data.length} prospects`);
