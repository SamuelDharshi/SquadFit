import type { ChainService } from './ChainService';
import { MockChainService } from './MockChainService';

export * from './ChainService';

/** Swap this for SolanaChainService once the on-chain program exists. */
export const chain: ChainService = new MockChainService();
