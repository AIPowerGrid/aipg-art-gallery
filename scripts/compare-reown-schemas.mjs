// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { isDeepStrictEqual } from 'node:util';

assert.ok(process.argv[2], 'Usage: node scripts/compare-reown-schemas.mjs ORIGINAL_INSTALL_ROOT');
const originalRoot = path.resolve(process.argv[2], 'node_modules/@reown/appkit-wallet');
const originalFile = path.join(originalRoot, 'dist/esm/src/W3mFrameSchema.js');
const fixture = JSON.parse(readFileSync(new URL('fixtures/reown-schema-baseline.json', import.meta.url)));
const require = createRequire(path.join(originalRoot, 'package.json'));
assert.equal(JSON.parse(readFileSync(path.join(originalRoot, 'package.json'))).version, '1.8.19');
assert.equal(require('zod/package.json').version, '3.22.4');
assert.equal(createHash('sha256').update(readFileSync(originalFile)).digest('hex'), fixture.sourceSha256.frame);
const original = await import(pathToFileURL(originalFile));
const current = await import(new URL('../node_modules/@reown/appkit-wallet/dist/esm/src/W3mFrameSchema.js', import.meta.url));

function paths(value, prefix = []) {
  if (value === null || typeof value !== 'object') return [prefix];
  return [prefix, ...Object.entries(value).flatMap(([key, child]) => paths(child, [...prefix, key]))];
}
function mutate(input, keys, value) {
  if (!keys.length) return structuredClone(value);
  const result = structuredClone(input);
  let owner = result;
  for (const key of keys.slice(0, -1)) owner = owner[key];
  owner[keys.at(-1)] = structuredClone(value);
  return result;
}
function parse(schema, input) {
  try {
    const result = schema.safeParse(structuredClone(input));
    return result.success ? { success: true, data: result.data } : { success: false };
  } catch (error) {
    return { success: false, throws: error.constructor.name };
  }
}
const values = [undefined, null, false, true, 0, -1, 1.5, [], {}, '', 'x',
  '0x1111111111111111111111111111111111111111', 'user+tag@example.invalid',
  'a..b@example.invalid', 'a@localhost', 'user@sub.example.invalid', { extra: 'value' }, [null]];
let checked = 0;
let acceptedByOriginal = 0;
for (const example of fixture.fixtures.filter(item => item.success && !item.missing)) {
  const before = example.name.split('.').reduce((value, key) => value[key], original);
  const after = example.name.split('.').reduce((value, key) => value[key], current);
  for (const keys of paths(example.input).slice(0, 20)) for (const value of values) {
    const input = mutate(example.input, keys, value);
    const first = parse(before, input), second = parse(after, input);
    checked++;
    if (first.success) acceptedByOriginal++;
    assert.ok(isDeepStrictEqual(first, second), `${example.name}: changed contract at ${keys.join('.')}`);
  }
}
console.log(JSON.stringify({ checked, acceptedByOriginal, differences: 0 }));
