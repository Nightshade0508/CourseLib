// The anonymous usage counters (public/runtime/usage.js) and the security rules that accept them
// (firebase/firestore.rules) must name the same counters, or the rules refuse every write.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';

const root = new URL('../../', import.meta.url);
const names = (s) => [...s.matchAll(/'([a-z_]+)'/g)].map((m) => m[1]);

test('the usage counters and the rules list the same names, and the rules check every one', async () => {
  const js = await readFile(new URL('public/runtime/usage.js', root), 'utf8');
  const rules = await readFile(new URL('firebase/firestore.rules', root), 'utf8');
  const keys = names(js.match(/USAGE_KEYS=\[([\s\S]*?)\];/)[1]);
  const allowed = names(rules.match(/hasOnly\(\[([^\]]*)\]\)/)[1]);
  const checked = [...rules.matchAll(/grows\(d, o, '([a-z_]+)'\)/g)].map((m) => m[1]);
  assert.ok(keys.length >= 20);
  assert.deepEqual(allowed, keys);
  assert.deepEqual(checked, keys);
});
