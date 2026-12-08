// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { test } from 'node:test';
import { pathToFileURL } from 'node:url';
import { z } from 'zod';

const root = new URL('../node_modules/', import.meta.url);
const frame = await import(new URL('@reown/appkit-wallet/dist/esm/src/W3mFrameSchema.js', root));
const fixture = JSON.parse(readFileSync(new URL('fixtures/reown-schema-baseline.json', import.meta.url)));
const baseRequire = createRequire(new URL('@base-org/account/package.json', root));
const coinbaseRoot = new URL('../', pathToFileURL(baseRequire.resolve('@coinbase/cdp-sdk')));

test('Reown preserves all 633 original validation outcomes and parsed outputs', () => {
  assert.equal(fixture.fixtures.length, 633);
  for (const example of fixture.fixtures) {
    const schema = example.name.split('.').reduce((value, key) => value[key], frame);
    const input = example.missing ? undefined : structuredClone(example.input);
    const result = schema.safeParse(input);
    assert.equal(result.success, example.success, example.name);
    if (result.success) {
      if (example.dataMissing) assert.equal(result.data, undefined, example.name);
      else assert.deepEqual(JSON.parse(JSON.stringify(result.data)), example.data, example.name);
    }
  }
});

test('wallet validators resolve native patched Zod, never its v3 compatibility path', () => {
  for (const packageRoot of [new URL('@reown/appkit-wallet/', root), coinbaseRoot]) {
    const file = new URL('package.json', packageRoot);
    assert.ok(JSON.parse(readFileSync(file)).version);
    const require = createRequire(file);
    assert.equal(require('zod/package.json').version, '4.6.7');
    assert.ok(require('zod').z.object({})._zod);
  }
  assert.ok(frame.FrameGetUserResponse._zod);
  const declarations = readFileSync(new URL('@reown/appkit-wallet/dist/types/src/W3mFrameSchema.d.ts', root), 'utf8');
  assert.ok(!declarations.includes('ZodTypeAny') && !declarations.includes('ZodTypeDef'));
});

test('optional permission parameters remain optional and malformed events fail', () => {
  assert.equal(frame.WalletRevokePermissionsRequest.safeParse({ method: 'wallet_revokePermissions' }).success, true);
  assert.equal(frame.WalletGetAssetsRequest.safeParse({ method: 'wallet_getAssets' }).success, true);
  assert.equal(frame.W3mFrameSchema.frameEvent.safeParse({
    type: '@w3m-frame/SWITCH_NETWORK_SUCCESS', payload: { chainId: [] },
  }).success, false);
  assert.equal(frame.AppSwitchNetworkRequest.safeParse({ chainId: 8453 }).success, true);
  assert.equal(frame.AppSwitchNetworkRequest.safeParse({}).success, false);
});

test('the patched collection validator rejects oversized input before element visits', () => {
  let visits = 0;
  const input = new Proxy(Array(3), {
    get(target, key, receiver) {
      if (typeof key === 'string' && /^\d+$/.test(key)) visits++;
      return Reflect.get(target, key, receiver);
    },
  });
  assert.equal(z.array(z.string()).max(2).safeParse(input).success, false);
  assert.equal(visits, 0);
});

test('the official Coinbase update validates nonempty EIP-712 records', async () => {
  const { SignEvmTypedDataFieldCriterionSchema: schema } = await import(
    new URL('_esm/policies/evmSchema.js', coinbaseRoot));
  const input = { type: 'evmTypedDataField',
    types: { types: { Message: [{ name: 'message', type: 'string' }] }, primaryType: 'Message' },
    conditions: [{ path: 'message', match: '^hello' }] };
  assert.deepEqual(schema.parse(input), input);
  const invalid = structuredClone(input);
  invalid.types.types.Message[0].type = 3;
  assert.equal(schema.safeParse(invalid).success, false);
});
