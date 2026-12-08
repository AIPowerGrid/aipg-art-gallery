// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid

import { expect, test } from '@playwright/test';

for (const width of [390, 1280]) {
  test(`patched wallet choices connect and disconnect without changing the Google session at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const errors: string[] = [];
    page.on('pageerror', error => errors.push(error.message));
    let linkWrites = 0;
    await page.addInitScript(() => {
      const account = '0x1111111111111111111111111111111111111111';
      const listeners = new Map<string, Set<(...args: unknown[]) => void>>();
      const emit = (event: string, value: unknown) => {
        setTimeout(() => [...(listeners.get(event) || [])].forEach(callback => callback(value)), 0);
      };
      const provider = {
        isMetaMask: true,
        isConnected: () => true,
        on(event: string, callback: (...args: unknown[]) => void) {
          if (!listeners.has(event)) listeners.set(event, new Set());
          listeners.get(event)!.add(callback);
        },
        removeListener(event: string, callback: (...args: unknown[]) => void) {
          listeners.get(event)?.delete(callback);
        },
        async request({ method }: { method: string }) {
          const requests = JSON.parse(sessionStorage.getItem('fixture-wallet-requests') || '[]') as string[];
          requests.push(method);
          sessionStorage.setItem('fixture-wallet-requests', JSON.stringify(requests));
          const connected = () => localStorage.getItem('fixture-wallet-connected') === 'true';
          switch (method) {
            case 'eth_chainId': return '0x2105';
            case 'net_version': return '8453';
            case 'eth_accounts': return connected() ? [account] : [];
            case 'eth_requestAccounts':
              localStorage.setItem('fixture-wallet-connected', 'true');
              emit('accountsChanged', [account]);
              return [account];
            case 'wallet_requestPermissions':
              localStorage.setItem('fixture-wallet-connected', 'true');
              return [{ parentCapability: 'eth_accounts' }];
            case 'wallet_getPermissions': return connected() ? [{ parentCapability: 'eth_accounts' }] : [];
            case 'wallet_revokePermissions':
              localStorage.removeItem('fixture-wallet-connected');
              emit('accountsChanged', []);
              return null;
            case 'personal_sign':
              throw Object.assign(new Error('User rejected request'), { code: 4001 });
            case 'eth_getBalance': return '0x0';
            default: throw new Error(`Unexpected read-only wallet RPC: ${method}`);
          }
        },
      };
      Object.defineProperty(window, 'ethereum', { value: provider, configurable: true });
      const announce = () => window.dispatchEvent(new CustomEvent('eip6963:announceProvider', {
        detail: { provider, info: {
          uuid: '00000000-0000-4000-8000-000000000001', name: 'MetaMask', rdns: 'io.metamask',
          icon: 'data:image/svg+xml,%3Csvg xmlns="http://www.w3.org/2000/svg"/%3E',
        } },
      }));
      window.addEventListener('eip6963:requestProvider', announce);
      announce();
    });
    await page.route('https://pulse.walletconnect.org/batch**', route => route.fulfill({ status: 200, body: '{}' }));
    await page.route('**/api-preview/**', async route => {
      const path = new URL(route.request().url()).pathname.replace(/^\/api-preview/, '');
      if (path === '/auth/me') {
        await route.fulfill({ json: { authMethod: 'google', accountId: 'account-wallet-test',
          googleId: 'wallet-test', email: 'wallet@example.test', name: 'Wallet Test' } });
      } else if (path === '/auth/link-wallet/nonce') {
        await route.fulfill({ json: { nonce: 'synthetic-wallet-dependency-check' } });
      } else if (path === '/auth/link-wallet') {
        linkWrites++;
        await route.fulfill({ status: 400, json: { error: 'No real signatures allowed in fixture' } });
      } else if (path.startsWith('/gallery')) {
        await route.fulfill({ json: { items: [], total: 0, hasMore: false, nextOffset: 0 } });
      } else {
        await route.fulfill({ status: 404, json: { error: 'not found' } });
      }
    });
    await page.goto('/');
    if (width < 1280) await page.getByRole('button', { name: 'Toggle menu' }).click();
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await page.getByRole('button', { name: 'Link wallet', exact: true }).click();
    for (const name of [/MetaMask/, /^Base$/, /^Rainbow$/, /WalletConnect/]) {
      await expect(page.getByRole('button', { name }).first()).toBeVisible();
    }
    await page.getByRole('button', { name: /MetaMask/ }).first().click();
    await expect(page.getByRole('dialog', { name: 'Connect a Wallet' })).toHaveCount(0);
    // The chooser closes the account popover; mounting it again resumes the
    // explicit link intent and lets the synthetic wallet reject the signature.
    if (!(await page.getByRole('button', { name: 'Account', exact: true }).isVisible())) {
      await page.getByRole('button', { name: 'Toggle menu' }).click();
    }
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await expect(page.getByText('Signature cancelled', { exact: true })).toBeVisible();
    await expect(page.getByText('wallet@example.test', { exact: true })).toBeVisible();
    await page.getByRole('button', { name: 'Disconnect', exact: true }).click();
    await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toHaveCount(0);
    const prompts = () => page.evaluate(() => (JSON.parse(sessionStorage.getItem('fixture-wallet-requests') || '[]') as string[])
      .filter(method => ['eth_requestAccounts', 'wallet_requestPermissions', 'personal_sign'].includes(method)));
    const beforeReload = await prompts();
    expect(beforeReload.filter(method => method === 'personal_sign')).toHaveLength(1);
    await page.reload();
    if (width < 1280) await page.getByRole('button', { name: 'Toggle menu' }).click();
    await page.getByRole('button', { name: 'Account', exact: true }).click();
    await expect(page.getByText('wallet@example.test', { exact: true })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Disconnect', exact: true })).toHaveCount(0);
    expect(await prompts()).toEqual(beforeReload);
    expect(linkWrites).toBe(0);
    expect(errors).toEqual([]);
    await page.screenshot({ path: test.info().outputPath('wallet-after-disconnect.png'), fullPage: true });
  });
}
