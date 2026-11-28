/** Attaches a wallet only after it has signed for this account. */
import { Buffer } from 'node:buffer';
import nacl from 'npm:tweetnacl@1.0.3';
import { web3 } from '../_shared/chain.ts';
import { HttpError, admin, serve } from '../_shared/http.ts';

serve(async ({ userId, body }) => {
  const service = admin();
  if (body.action === 'unlink') {
    const { error } = await service.from('profiles').update({ wallet_address: null }).eq('id', userId);
    if (error) throw error;
    return { ok: true };
  }
  if (body.action !== 'link') throw new HttpError(400, 'unknown_action');

  let address: web3.PublicKey;
  try {
    address = new web3.PublicKey(String(body.address));
  } catch {
    throw new HttpError(400, 'invalid_wallet');
  }
  const signature = Uint8Array.from(Buffer.from(String(body.signature ?? ''), 'base64'));
  const message = new TextEncoder().encode(`SquadFit: link this wallet to account ${userId}`);
  if (signature.length !== 64 || !nacl.sign.detached.verify(message, signature, address.toBytes())) {
    throw new HttpError(401, 'bad_signature');
  }
  const { error } = await service
    .from('profiles')
    .update({ wallet_address: address.toBase58() })
    .eq('id', userId);
  if (error) throw new HttpError(409, error.code === '23505' ? 'wallet_in_use' : error.message);
  return { address: address.toBase58() };
});
