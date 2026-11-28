import type { ChainService } from './ChainService';
import { DatabaseChainService } from './DatabaseChainService';

export * from './ChainService';

/** Squad money moves to Solana once the squad program exists. */
export const chain: ChainService = new DatabaseChainService();
