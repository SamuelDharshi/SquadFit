/* eslint-disable */
/** Client for the teams program. The caller passes in @solana/web3.js. */

export const TEAMS_PROGRAM_ID = '4eDLALDSrwJj5eCykTbVjJptadBP6jEkcKhksehzUYVo';
const TOKEN_PROGRAM_ID = 'TokenkegQfeZyiNwAJbNbGKPFXCWuBvf9Ss623VQ5DA';

// First 8 bytes of sha256("global:<instruction>"), as Anchor defines them.
const DISCRIMINATORS = {
  claim_grand: [90, 92, 67, 4, 108, 230, 201, 58],
  claim_season: [155, 203, 46, 71, 104, 34, 55, 144],
  claim_team: [96, 62, 133, 78, 166, 22, 10, 25],
  complete_milestone: [137, 164, 160, 100, 33, 64, 178, 10],
  create_team: [122, 161, 98, 67, 178, 128, 116, 113],
  deposit_stake: [160, 167, 9, 220, 74, 243, 228, 43],
  initialize: [175, 175, 109, 31, 13, 152, 155, 237],
  join_team: [244, 30, 215, 53, 96, 145, 4, 206],
  leave_team: [10, 158, 72, 167, 4, 75, 99, 87],
  settle_global_week: [115, 156, 69, 195, 45, 201, 146, 97],
  settle_season: [91, 64, 39, 89, 115, 21, 165, 179],
  settle_team_week: [194, 134, 98, 12, 137, 172, 46, 179],
  start_first_week: [124, 6, 34, 217, 39, 234, 190, 217],
  start_week: [135, 49, 113, 83, 218, 218, 193, 83],
};

export function teamsProgram(web3) {
  const { PublicKey, SystemProgram, TransactionInstruction } = web3;
  const programId = new PublicKey(TEAMS_PROGRAM_ID);
  const tokenProgram = new PublicKey(TOKEN_PROGRAM_ID);
  const text = (s) => new TextEncoder().encode(s);
  const number = (size, write) => {
    const out = new Uint8Array(size);
    write(new DataView(out.buffer));
    return out;
  };
  const u32 = (n) => number(4, (v) => v.setUint32(0, n, true));
  const i64 = (n) => number(8, (v) => v.setBigInt64(0, BigInt(n), true));

  /** Team names are unique ignoring case, so the address uses the lower-case name. */
  const nameBytes = (name) => {
    const out = new Uint8Array(32);
    const bytes = text(name.trim().toLowerCase());
    if (bytes.length > 32) throw new Error('name_too_long');
    out.set(bytes);
    return out;
  };
  const pda = (...seeds) => PublicKey.findProgramAddressSync(seeds, programId)[0];
  const config = pda(text('config'));
  const treasury = pda(text('treasury'));
  const weekAddress = (n) => pda(text('week'), u32(n));
  /** `first` is the chain number of the season's first week. */
  const seasonAddress = (first) => pda(text('season'), u32(first));
  const teamAddress = (name) => pda(text('team'), nameBytes(name));
  const teamWeekAddress = (team, week) => pda(text('team_week'), team.toBytes(), u32(week));
  const weekVault = (teamWeek) => pda(text('week_vault'), teamWeek.toBytes());

  const r = (pubkey) => ({ pubkey, isSigner: false, isWritable: false });
  const w = (pubkey) => ({ pubkey, isSigner: false, isWritable: true });
  const s = (pubkey) => ({ pubkey, isSigner: true, isWritable: false });
  const sw = (pubkey) => ({ pubkey, isSigner: true, isWritable: true });
  const sys = r(SystemProgram.programId);

  const instruction = (name, keys, ...args) => {
    const parts = [new Uint8Array(DISCRIMINATORS[name]), ...args];
    const data = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
    parts.reduce((at, p) => (data.set(p, at), at + p.length), 0);
    return new TransactionInstruction({ programId, keys, data: globalThis.Buffer.from(data) });
  };

  const reader = (data) => {
    const view = new DataView(data.buffer, data.byteOffset, data.byteLength);
    let at = 8;
    const api = {
      u8: () => view.getUint8(at++),
      u16: () => ((at += 2), view.getUint16(at - 2, true)),
      u32: () => ((at += 4), view.getUint32(at - 4, true)),
      u64: () => ((at += 8), Number(view.getBigUint64(at - 8, true))),
      i64: () => ((at += 8), Number(view.getBigInt64(at - 8, true))),
      key: () => new PublicKey(data.subarray(at, (at += 32))),
      skip: (n) => (at += n),
      list: (read, n) => Array.from({ length: n }, read),
    };
    return api;
  };

  return {
    programId,
    config,
    treasury,
    weekAddress,
    seasonAddress,
    teamAddress,
    teamWeekAddress,
    weekVault,

    initialize({ admin, mint, oracle }) {
      return instruction('initialize', [sw(admin), w(config), r(mint), w(treasury), r(tokenProgram), sys], oracle.toBytes());
    },
    startFirstWeek({ admin, number: n, startTs, daySeconds }) {
      return instruction('start_first_week', [sw(admin), r(config), w(weekAddress(n)), sys], u32(n), i64(startTs), i64(daySeconds));
    },
    /** Anyone: opens week `previous + 1`. */
    startWeek({ caller, previous }) {
      return instruction('start_week', [sw(caller), r(weekAddress(previous)), w(weekAddress(previous + 1)), sys]);
    },
    createTeam({ admin, name }) {
      return instruction('create_team', [sw(admin), r(config), w(teamAddress(name)), sys], nameBytes(name));
    },
    joinTeam({ member, admin, team }) {
      return instruction('join_team', [s(member), s(admin), r(config), w(team)]);
    },
    leaveTeam({ member, admin, team }) {
      return instruction('leave_team', [r(member), s(admin), r(config), w(team)]);
    },
    deposit({ member, payer, week, season, team, mint, memberToken }) {
      const teamWeek = teamWeekAddress(team, week);
      return instruction('deposit_stake', [
        s(member), sw(payer), r(config), w(weekAddress(week)), w(seasonAddress(season)), w(team),
        w(teamWeek), r(mint), w(weekVault(teamWeek)), w(memberToken), r(tokenProgram), sys,
      ]);
    },
    /** `previous` is the team's TeamWeek from the week before, or null. */
    complete({ oracle, week, team, member, day, previous }) {
      return instruction(
        'complete_milestone',
        [s(oracle), r(config), r(weekAddress(week)), r(member), w(teamWeekAddress(team, week)), r(previous ?? programId)],
        new Uint8Array([day]),
      );
    },
    settleTeam({ caller, week, season, team, mint }) {
      const teamWeek = teamWeekAddress(team, week);
      return instruction('settle_team_week', [
        s(caller), r(config), w(weekAddress(week)), w(seasonAddress(season)), w(teamWeek), r(mint),
        w(treasury), w(weekVault(teamWeek)), r(tokenProgram),
      ]);
    },
    settleGlobal({ caller, week, season }) {
      return instruction('settle_global_week', [sw(caller), w(weekAddress(week)), w(seasonAddress(season)), sys]);
    },
    settleSeason({ caller, season }) {
      return instruction('settle_season', [s(caller), w(seasonAddress(season))]);
    },
    claimTeam({ member, week, team, mint, memberToken }) {
      const teamWeek = teamWeekAddress(team, week);
      return instruction('claim_team', [
        s(member), r(config), w(teamWeek), r(mint), w(weekVault(teamWeek)), w(memberToken), r(tokenProgram),
      ]);
    },
    claimGrand({ member, week, team, mint, memberToken }) {
      return instruction('claim_grand', [
        s(member), r(config), r(weekAddress(week)), w(teamWeekAddress(team, week)),
        r(mint), w(treasury), w(memberToken), r(tokenProgram),
      ]);
    },
    /** `week` is the season's fourth week. */
    claimSeason({ member, week, season, team, mint, memberToken }) {
      return instruction('claim_season', [
        s(member), r(config), r(seasonAddress(season)), w(teamWeekAddress(team, week)),
        r(mint), w(treasury), w(memberToken), r(tokenProgram),
      ]);
    },

    decodeTeam(data) {
      const d = reader(data);
      d.skip(32);
      return { members: d.list(d.key, d.u32()) };
    },
    decodeWeek(data) {
      const d = reader(data);
      return {
        number: d.u32(),
        weekNo: d.u32(),
        firstWeek: d.u32(),
        startTs: d.i64(),
        daySeconds: d.i64(),
        entered: d.u16(),
        settled: d.u16(),
        bestTotal: d.u64(),
        bestCount: d.u64(),
        topTeams: d.list(d.key, d.u32()),
        globalSettled: d.u8() === 1,
      };
    },
    decodeSeason(data) {
      const d = reader(data);
      const firstWeek = d.u32();
      const entries = d.list(
        () => ({ team: d.key(), wins: d.u8(), points: d.u32(), memberWeeks: d.u32() }),
        d.u32(),
      );
      const weeksSettled = d.u8();
      const champions = d.list(d.key, d.u32());
      return { firstWeek, entries, weeksSettled, champions, settled: d.u8() === 1 };
    },
    decodeTeamWeek(data) {
      const d = reader(data);
      const team = d.key();
      const week = d.u32();
      const count = d.u8();
      const roster = d.list(d.key, 8).slice(0, count);
      return {
        team,
        week,
        count,
        roster,
        pot: d.u64(),
        finishers: d.list(d.u8, 6),
        done: d.list(d.u8, 8),
        dayPoints: d.list(() => d.list(d.u8, 6), 8),
        totals: d.list(d.u8, 8),
        winners: d.u8(),
        claimable: d.list(d.u64, 8),
        grandClaimed: d.u8(),
        seasonClaimed: d.u8(),
        settled: d.u8() === 1,
      };
    },
  };
}
