// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid

import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync, copyFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import ts from 'typescript';

// Input: packages/wallet/src/W3mFrameSchema.ts from upstream commit
// 9f025c2fae0684544117bbca755dbb39f1e9606f (@reown/appkit-wallet@1.8.19).
// This generates declarations only; runtime edits remain explicit in the patch.
const require = createRequire(import.meta.url);
const source = readFileSync(process.argv[2], 'utf8');
assert.equal(createHash('sha256').update(source).digest('hex'),
  'b345c4b5ef126fd39163a029c920f7902012603ef0abc03c0fb78f10a592f19a');
const root = path.resolve('node_modules/@reown/appkit-wallet');
assert.equal(JSON.parse(readFileSync(path.join(root, 'package.json'))).version, '1.8.19');
const staging = path.resolve('node_modules/.cache/reown-schema-port');
mkdirSync(staging, { recursive: true });
copyFileSync(path.join(root, 'dist/types/src/W3mFrameConstants.d.ts'),
  path.join(staging, 'W3mFrameConstants.d.ts'));
const parsed = ts.createSourceFile('W3mFrameSchema.ts', source, ts.ScriptTarget.Latest, true);
let changed = 0;
const transformed = ts.transform(parsed, [context => {
  const optional = node => ts.factory.createCallExpression(
    ts.factory.createPropertyAccessExpression(node, 'optional'), undefined, []);
  const visit = node => {
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) &&
        ['WalletRevokePermissionsRequest', 'WalletGetAssetsRequest'].includes(node.name.text)) {
      const initializer = node.initializer;
      assert.ok(initializer && ts.isCallExpression(initializer));
      const object = initializer.arguments[0];
      assert.ok(object && ts.isObjectLiteralExpression(object));
      const properties = object.properties.map(property => {
        if (ts.isPropertyAssignment(property) && property.name.getText(parsed) === 'params') {
          assert.equal(property.initializer.getText(parsed), 'z.any()');
          changed++;
          return ts.factory.updatePropertyAssignment(property, property.name, optional(property.initializer));
        }
        return property;
      });
      return ts.factory.updateVariableDeclaration(node, node.name, node.exclamationToken, node.type,
        ts.factory.updateCallExpression(initializer, initializer.expression, initializer.typeArguments,
          [ts.factory.updateObjectLiteralExpression(object, properties)]));
    }
    if (ts.isPropertyAssignment(node) && node.name.getText(parsed) === 'payload' &&
        ts.isIdentifier(node.initializer) && node.initializer.text === 'RpcResponse') {
      changed++;
      return ts.factory.updatePropertyAssignment(node, node.name, optional(node.initializer));
    }
    return ts.visitEachChild(node, visit, context);
  };
  return node => ts.visitNode(node, visit);
}]);
assert.equal(changed, 3, 'The port must preserve exactly three formerly optional fields');
writeFileSync(path.join(staging, 'W3mFrameSchema.ts'), ts.createPrinter().printFile(transformed.transformed[0]));
transformed.dispose();
execFileSync(process.execPath, [require.resolve('typescript/bin/tsc'),
  path.join(staging, 'W3mFrameSchema.ts'), '--declaration', '--emitDeclarationOnly',
  '--strict', '--skipLibCheck', '--target', 'ES2022', '--module', 'NodeNext',
  '--moduleResolution', 'NodeNext', '--outDir', path.join(staging, 'out')], { stdio: 'inherit' });
const declaration = readFileSync(path.join(staging, 'out/W3mFrameSchema.d.ts'), 'utf8');
assert.ok(!declaration.includes('ZodTypeAny') && !declaration.includes('ZodTypeDef'));
writeFileSync(path.join(root, 'dist/types/src/W3mFrameSchema.d.ts'),
  '// Modified by AI Power Grid: native Zod 4.6.7 declarations; original Reown license retained.\n' + declaration);
console.log('Generated native Zod 4 declarations from the hash-pinned Reown source');
