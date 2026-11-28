import type { ChainService } from './ChainService';
import { SolanaChainService } from './SolanaChainService';

export * from './ChainService';

export const chain: ChainService = new SolanaChainService();
