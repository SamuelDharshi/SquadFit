/**
 * Mints the 4-week streak badge: a Token-2022 token that cannot be transferred.
 * The streak is read from the squads program, not from our database.
 */
import {
  AuthorityType,
  ExtensionType,
  LENGTH_SIZE,
  TOKEN_2022_PROGRAM_ID,
  TYPE_SIZE,
  createAssociatedTokenAccountInstruction,
  createInitializeMetadataPointerInstruction,
  createInitializeMintInstruction,
  createInitializeNonTransferableMintInstruction,
  createMintToInstruction,
  createSetAuthorityInstruction,
  getAssociatedTokenAddressSync,
  getMintLen,
} from 'npm:@solana/spl-token@0.4.13';
import { createInitializeInstruction, pack } from 'npm:@solana/spl-token-metadata@0.1.6';
import { connection, send, treasury, walletOf, web3 } from '../_shared/chain.ts';
import { HttpError, admin, serve } from '../_shared/http.ts';
import { squadsProgram } from '../_shared/squads-program.js';

const NEEDED = 4;
const URI = 'https://raw.githubusercontent.com/SamuelDharshi/SquadFit/main/docs/badge.json';
const squads = squadsProgram(web3);

serve(async ({ userId }) => {
  const owner = await walletOf(userId);
  const service = admin();
  const { data: existing } = await service
    .from('badges')
    .select('mint, tx_signature')
    .or(`user_id.eq.${userId},wallet.eq.${owner.toBase58()}`)
    .maybeSingle();
  if (existing) return { mint: existing.mint, signature: existing.tx_signature };

  const info = await connection.getAccountInfo(squads.streakAddress(owner));
  const best = info ? squads.decodeStreak(info.data).best : 0;
  if (best < NEEDED) throw new HttpError(409, 'streak_too_short');

  const payer = treasury();
  const mint = web3.Keypair.generate();
  const metadata = {
    mint: mint.publicKey,
    name: 'SquadFit 4-week streak',
    symbol: 'SFIT4',
    uri: URI,
    additionalMetadata: [] as [string, string][],
  };
  const space = getMintLen([ExtensionType.NonTransferable, ExtensionType.MetadataPointer]);
  const metadataSpace = TYPE_SIZE + LENGTH_SIZE + pack(metadata).length;
  const account = getAssociatedTokenAddressSync(mint.publicKey, owner, false, TOKEN_2022_PROGRAM_ID);
  const program = TOKEN_2022_PROGRAM_ID;

  const signature = await send(
    [
      web3.SystemProgram.createAccount({
        fromPubkey: payer.publicKey,
        newAccountPubkey: mint.publicKey,
        space,
        lamports: await connection.getMinimumBalanceForRentExemption(space + metadataSpace),
        programId: program,
      }),
      createInitializeNonTransferableMintInstruction(mint.publicKey, program),
      createInitializeMetadataPointerInstruction(mint.publicKey, null, mint.publicKey, program),
      createInitializeMintInstruction(mint.publicKey, 0, payer.publicKey, null, program),
      createInitializeInstruction({
        programId: program,
        metadata: mint.publicKey,
        updateAuthority: payer.publicKey,
        mint: mint.publicKey,
        mintAuthority: payer.publicKey,
        name: metadata.name,
        symbol: metadata.symbol,
        uri: metadata.uri,
      }),
      createAssociatedTokenAccountInstruction(payer.publicKey, account, owner, mint.publicKey, program),
      createMintToInstruction(mint.publicKey, account, payer.publicKey, 1, [], program),
      // No more can ever be minted.
      createSetAuthorityInstruction(
        mint.publicKey,
        payer.publicKey,
        AuthorityType.MintTokens,
        null,
        [],
        program,
      ),
    ],
    [payer, mint],
  );

  const { error } = await service.from('badges').insert({
    user_id: userId,
    wallet: owner.toBase58(),
    mint: mint.publicKey.toBase58(),
    tx_signature: signature,
  });
  if (error) throw error;
  return { mint: mint.publicKey.toBase58(), signature };
});
