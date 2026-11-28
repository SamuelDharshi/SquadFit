/**
 * Mints the season champion badge: a Token-2022 token that cannot be transferred.
 * Who won is read from the teams program, not from our database.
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
import {
  chainSeason,
  chainTeamWeek,
  depositTeam,
  readWeek,
  seasonOf,
  teams,
} from '../_shared/team-chain.ts';

const URI = 'https://raw.githubusercontent.com/SamuelDharshi/SquadFit/main/docs/champion.json';

serve(async ({ userId, body }) => {
  const owner = await walletOf(userId);
  const service = admin();
  const week = await readWeek(Number(body.weekId));
  const first = seasonOf(week);
  const { data: existing } = await service
    .from('season_badges')
    .select('mint, tx_signature')
    .match({ first_chain: first, user_id: userId })
    .maybeSingle();
  if (existing) return { mint: existing.mint, signature: existing.tx_signature };

  // The program must name this team champion, with this wallet in its final week.
  const team = await depositTeam(userId, week.id);
  const address = teams.teamAddress(team.name);
  const season = await chainSeason(first);
  const roster = (await chainTeamWeek(address, first + 3))?.roster ?? [];
  const champion =
    season?.settled &&
    season.champions.some((c: web3.PublicKey) => c.equals(address)) &&
    roster.some((m: web3.PublicKey) => m.equals(owner));
  if (!champion) throw new HttpError(409, 'not_champion');

  const payer = treasury();
  const mint = web3.Keypair.generate();
  const metadata = {
    mint: mint.publicKey,
    name: 'SquadFit season champion',
    symbol: 'SFCHAMP',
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

  const { error } = await service.from('season_badges').insert({
    first_chain: first,
    user_id: userId,
    mint: mint.publicKey.toBase58(),
    tx_signature: signature,
  });
  if (error) throw error;
  return { mint: mint.publicKey.toBase58(), signature };
});
