/**
 * Client for the SquadFit program. Plain JavaScript so the edge functions (Deno)
 * and the Node scripts can share it; the caller passes in @solana/web3.js.
 * Discriminators come from program/out/squadfit.json.
 */

/* eslint-disable */
export const PROGRAM_ID = 'FZ4fQsh7SYSYcUaaE7U2saU3Ns4MXQ8kxvXMXveXVp6W';
export const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

const DISCRIMINATORS = {
  start_week: [135, 49, 113, 83, 218, 218, 193, 83],
  complete_milestone: [137, 164, 160, 100, 33, 64, 178, 10],
  settle_week: [181, 116, 166, 36, 229, 203, 235, 120],
  claim_prize: [157, 233, 139, 121, 246, 62, 234, 235],
};

export function squadfit(web3) {
  const { PublicKey, SystemProgram, TransactionInstruction } = web3;
  const programId = new PublicKey(PROGRAM_ID);
  const tokenProgram = new PublicKey(TOKEN_PROGRAM_ID);
  const text = (s) => new TextEncoder().encode(s);

  const bytes = (size, write) => {
    const out = new Uint8Array(size);
    write(new DataView(out.buffer));
    return out;
  };
  const u32 = (n) => bytes(4, (v) => v.setUint32(0, n, true));
  const i64 = (n) => bytes(8, (v) => v.setBigInt64(0, BigInt(n), true));
  const u64 = (n) => bytes(8, (v) => v.setBigUint64(0, BigInt(n), true));

  const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  const weekAddress = (admin, number) => pda(text('week'), admin.toBytes(), u32(number));
  const vaultAddress = (week) => pda(text('prize'), week.toBytes());
  const dayAddress = (week, day) => pda(text('day'), week.toBytes(), new Uint8Array([day]));
  const scoreAddress = (week, player) => pda(text('score'), week.toBytes(), player.toBytes());

  const meta = (pubkey, isWritable = false, isSigner = false) => ({ pubkey, isWritable, isSigner });

  const instruction = (name, keys, ...args) => {
    const parts = [new Uint8Array(DISCRIMINATORS[name]), ...args];
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const part of parts) {
      data.set(part, at);
      at += part.length;
    }
    return new TransactionInstruction({ programId, keys, data: globalThis.Buffer.from(data) });
  };

  return {
    programId,
    tokenProgram,
    weekAddress,
    vaultAddress,
    dayAddress,
    scoreAddress,

    startWeek({ admin, number, oracle, mint, adminToken, startTs, daySeconds, prize }) {
      const week = weekAddress(admin, number);
      return instruction(
        'start_week',
        [
          meta(admin, true, true),
          meta(week, true),
          meta(mint),
          meta(vaultAddress(week), true),
          meta(adminToken, true),
          meta(tokenProgram),
          meta(SystemProgram.programId),
        ],
        u32(number),
        oracle.toBytes(),
        i64(startTs),
        i64(daySeconds),
        u64(prize),
      );
    },

    completeMilestone({ oracle, week, player, day }) {
      return instruction(
        'complete_milestone',
        [
          meta(oracle, true, true),
          meta(week, true),
          meta(player),
          meta(dayAddress(week, day), true),
          meta(scoreAddress(week, player), true),
          meta(SystemProgram.programId),
        ],
        new Uint8Array([day]),
      );
    },

    settleWeek({ caller, week }) {
      return instruction('settle_week', [meta(caller, false, true), meta(week, true)]);
    },

    claimPrize({ winner, week, mint, winnerToken }) {
      return instruction('claim_prize', [
        meta(winner, false, true),
        meta(week, true),
        meta(mint),
        meta(vaultAddress(week), true),
        meta(winnerToken, true),
        meta(tokenProgram),
      ]);
    },

    decodeWeek(data) {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      let at = 8;
      const key = () => new PublicKey(data.subarray(at, (at += 32)));
      const admin = key();
      const oracle = key();
      const mint = key();
      const number = view.getUint32(at, true);
      at += 4;
      const startTs = Number(view.getBigInt64(at, true));
      const daySeconds = Number(view.getBigInt64(at + 8, true));
      const prize = Number(view.getBigUint64(at + 16, true));
      at += 24;
      const topScore = view.getUint8(at++);
      const count = view.getUint32(at, true);
      at += 4;
      const winners = Array.from({ length: count }, key);
      const claimed = view.getUint32(at, true);
      const settled = view.getUint8(at + 4) === 1;
      return { admin, oracle, mint, number, startTs, daySeconds, prize, topScore, winners, claimed, settled };
    },

    /** `finishCount` and the first five wallets of one day. */
    decodeDay(data) {
      const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
      return {
        finishCount: view.getUint32(41, true),
        firstFive: Array.from({ length: 5 }, (_, i) =>
          new PublicKey(data.subarray(45 + i * 32, 77 + i * 32)),
        ),
      };
    },

    decodeScore(data) {
      return { dayPoints: Array.from(data.subarray(72, 78)), done: data[78], total: data[79] };
    },
  };
}
