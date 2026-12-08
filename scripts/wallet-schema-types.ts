// SPDX-License-Identifier: AGPL-3.0-or-later
// SPDX-FileCopyrightText: 2026 AI Power Grid

import type { W3mFrameConstants, W3mFrameTypes } from '@reown/appkit-wallet';

type Expect<T extends true> = T;
type IsAny<T> = 0 extends (1 & T) ? true : false;
type Network = W3mFrameTypes.Requests['AppSwitchNetworkRequest'];
type Revoke = Extract<W3mFrameTypes.RPCRequest, { method: 'wallet_revokePermissions' }>;
type Success = Extract<W3mFrameTypes.FrameEvent, {
  type: typeof W3mFrameConstants.FRAME_RPC_REQUEST_SUCCESS;
}>;

export type NetworkIsNotAny = Expect<IsAny<Network> extends false ? true : false>;
export type NetworkIdIsNotAny = Expect<IsAny<Network['chainId']> extends false ? true : false>;
export type NetworkRequiresChain = Expect<Record<string, never> extends Network ? false : true>;
export type NetworkAcceptsBase = Expect<{ chainId: 8453 } extends Network ? true : false>;
export type RevokeHasOptionalParams = Expect<{ method: 'wallet_revokePermissions' } extends Revoke ? true : false>;
export type SuccessPayloadIsOptional = Expect<{
  type: typeof W3mFrameConstants.FRAME_RPC_REQUEST_SUCCESS;
} extends Success ? true : false>;
