/* eslint-disable */
/** Client for the squads program. The caller passes in @solana/web3.js. */

export const SQUADS_PROGRAM_ID = '4kWn3Gcgsk64VRpFMazwY6HsFaLzhSRhw3hmu3yxX2U2';
const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

const DISCRIMINATORS = {
  create_squad: [5, 221, 149, 143, 156, 81, 164, 46],
  join_squad: [246, 32, 61, 115, 58, 136, 27, 49],
  pledge: [235, 47, 156, 254, 0, 88, 212, 142],
  vouch: [87, 240, 8, 21, 219, 179, 242, 177],
  report_progress: [193, 15, 225, 178, 41, 3, 144, 69],
  settle_squad_week: [239, 150, 146, 79, 14, 166, 245, 50],
  claim_squad: [17, 3, 27, 249, 61, 104, 174, 64],
};

export function squadsProgram(web3) {
  const { PublicKey, SystemProgram, TransactionInstruction } = web3;
  const programId = new PublicKey(SQUADS_PROGRAM_ID);
  const tokenProgram = new PublicKey(TOKEN_PROGRAM_ID);
  const text = (s) => new TextEncoder().encode(s);
  const number = (size, write) => {
    const out = new Uint8Array(size);
    write(new DataView(out.buffer));
    return out;
  };
  const u32 = (n) => number(4, (v) => v.setUint32(0, n, true));
  const i64 = (n) => number(8, (v) => v.setBigInt64(0, BigInt(n), true));
  const u64 = (n) => number(8, (v) => v.setBigUint64(0, BigInt(n), true));

  const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  /** A database uuid as the 16 bytes that name the squad on-chain. */
  const idBytes = (uuid) =>
    Uint8Array.from(uuid.replace(/-/g, '').match(/../g).map((h) => parseInt(h, 16)));
  const squadAddress = (authority, id) => pda(text('squad'), authority.toBytes(), idBytes(id));
  const vaultAddress = (squad) => pda(text('vault'), squad.toBytes());
  const weekAddress = (squad, week) => pda(text('squad_week'), squad.toBytes(), u32(week));
  const streakAddress = (wallet) => pda(text('streak'), wallet.toBytes());

  const r = (pubkey) => ({ pubkey, isSigner: false, isWritable: false });
  const w = (pubkey) => ({ pubkey, isSigner: false, isWritable: true });
  const s = (pubkey) => ({ pubkey, isSigner: true, isWritable: false });
  const sw = (pubkey) => ({ pubkey, isSigner: true, isWritable: true });

  const instruction = (name, keys, ...args) => {
    const parts = [new Uint8Array(DISCRIMINATORS[name]), ...args];
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => (data.set(p, at), at + p.length), 0);
    return new TransactionInstruction({ programId, keys, data: globalThis.Buffer.from(data) });
  };

  const reader = (data) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let at = 8;
    return {
      u8: () => view.getUint8(at++),
      u32: () => ((at += 4), view.getUint32(at - 4, true)),
      u64: () => ((at += 8), Number(view.getBigUint64(at - 8, true))),
      i64: () => ((at += 8), Number(view.getBigInt64(at - 8, true))),
      key: () => new PublicKey(data.subarray(at, (at += 32))),
      skip: (n) => (at += n),
    };
  };

  return {
    programId,
    squadAddress,
    vaultAddress,
    weekAddress,
    streakAddress,

    createSquad({ authority, id, oracle, mint, goalTarget, pledge, weekSeconds, week, weekStart }) {
      const squad = squadAddress(authority, id);
      return instruction(
        'create_squad',
        [sw(authority), w(squad), r(mint), w(vaultAddress(squad)), r(tokenProgram), r(SystemProgram.programId)],
        idBytes(id),
        oracle.toBytes(),
        u32(goalTarget),
        u64(pledge),
        i64(weekSeconds),
        u32(week),
        i64(weekStart),
      );
    },
    joinSquad({ member, authority, squad }) {
      return instruction('join_squad', [
        s(member), sw(authority), w(squad), w(streakAddress(member)), r(SystemProgram.programId),
      ]);
    },
    pledge({ member, payer, squad, week, mint, memberToken }) {
      return instruction(
        'pledge',
        [
          s(member), sw(payer), r(squad), w(weekAddress(squad, week)), r(mint),
          w(vaultAddress(squad)), w(memberToken), r(tokenProgram), r(SystemProgram.programId),
        ],
        u32(week),
      );
    },
    vouch({ voucher, squad, week, mint, voucherToken, member, amount }) {
      return instruction(
        'vouch',
        [
          s(voucher), r(squad), w(weekAddress(squad, week)), r(mint),
          w(vaultAddress(squad)), w(voucherToken), r(tokenProgram),
        ],
        u32(week),
        member.toBytes(),
        u64(amount),
      );
    },
    reportProgress({ oracle, squad, week, member, progress }) {
      return instruction(
        'report_progress',
        [s(oracle), r(squad), w(weekAddress(squad, week))],
        u32(week),
        member.toBytes(),
        u32(progress),
      );
    },
    /** `pledgers`: wallets of everyone who pledged, in member order. */
    settleWeek({ caller, squad, week, pledgers }) {
      return instruction(
        'settle_squad_week',
        [
          sw(caller), w(squad), w(weekAddress(squad, week)), r(SystemProgram.programId),
          ...pledgers.map((p) => w(streakAddress(p))),
        ],
        u32(week),
      );
    },
    claim({ member, squad, week, mint, memberToken }) {
      return instruction(
        'claim_squad',
        [
          s(member), r(squad), w(weekAddress(squad, week)), r(mint),
          w(vaultAddress(squad)), w(memberToken), r(tokenProgram),
        ],
        u32(week),
      );
    },

    decodeSquad(data) {
      const d = reader(data);
      const authority = d.key();
      d.skip(32 + 32 + 16);
      const goalTarget = d.u32();
      const pledgeAmount = d.u64();
      const weekSeconds = d.i64();
      const week = d.u32();
      const weekStart = d.i64();
      const members = Array.from({ length: d.u32() }, d.key);
      return { authority, goalTarget, pledgeAmount, weekSeconds, week, weekStart, members };
    },
    decodeWeek(data) {
      const d = reader(data);
      d.skip(32);
      const week = d.u32();
      const pledged = d.u8();
      const reported = d.u8();
      const hit = d.u8();
      const progress = Array.from({ length: 8 }, d.u32);
      const vouches = Array.from({ length: d.u32() }, () => ({ voucher: d.u8(), member: d.u8(), amount: d.u64() }));
      const claimable = Array.from({ length: 8 }, d.u64);
      const pool = d.u64();
      const settled = d.u8() === 1;
      return { week, pledged, reported, hit, progress, vouches, claimable, pool, settled };
    },
    decodeStreak(data) {
      const d = reader(data);
      d.skip(32);
      return { current: d.u32(), best: d.u32(), completed: d.u32() };
    },
  };
}
