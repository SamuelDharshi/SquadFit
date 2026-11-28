/** Local calendar date as YYYY-MM-DD (not UTC). */
export function localDate(d = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export const deviceTimezone = () => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';

export const usdc = (amount: number) => `${Number(amount.toFixed(6))} USDC`;

export function timeLeft(ms: number): string {
  if (ms <= 0) return 'Week over';
  const s = Math.ceil(ms / 1000);
  if (s < 120) return `${s}s left`;
  if (s < 7200) return `${Math.floor(s / 60)}m left`;
  if (s < 172800) return `${Math.floor(s / 3600)}h left`;
  return `${Math.floor(s / 86400)} days left`;
}

const MESSAGES: Record<string, string> = {
  name_taken: 'That team name is taken.',
  name_too_long: 'Use a shorter team name.',
  already_in_team: 'You are already in a team.',
  team_full: 'This team already has 8 members.',
  team_too_small: 'A team needs 5 members before anyone can score.',
  no_team: 'Join a team first.',
  no_deposit: 'No deposit this week, so no points.',
  week_not_started: 'The week has not started yet.',
  DepositsClosed: 'Deposits closed when the week started.',
  AlreadyDeposited: 'You have already deposited.',
  treasury_empty: 'The prize treasury is empty.',
  teams_pending: 'Some teams have not settled yet.',
  camera_required: 'This exercise must be counted by the camera.',
  program_not_deployed: 'Deposits are not open yet: the team program is not on devnet.',
  mid_week: 'Teams only change between weeks.',
  MidWeek: 'Teams only change between weeks.',
  season_not_over: 'The season is not over yet.',
  not_champion: 'Only the champion team can mint this badge.',
  deposit_not_found: 'The deposit was not found on-chain yet. Try again.',
  streak_too_short: 'Hit your squad goal 4 weeks in a row first.',
  no_usdc: 'Not enough test USDC. Tap Get test USDC.',
  pledge_out_of_range: 'On-chain pledges are 1 to 10 USDC.',
  AlreadyPledged: 'You have already pledged this week.',
  AfterDeadline: 'This week is over. Settle it to start the next one.',
  SelfVouch: 'You cannot vouch for yourself.',
  Reciprocal: 'They already vouched for you this week.',
  DuplicateVouch: 'You already vouched for them this week.',
  MemberHasNotPledged: 'They need to pledge first.',
  BadVouchAmount: 'A vouch is at most 5 USDC.',
  SquadFull: 'This squad already has 8 members.',
  NothingToClaim: 'There is nothing to claim.',
  wallet_required: 'Connect your Solana wallet first (Profile tab).',
  no_wallet_found: 'No wallet found. Install the Phantom extension and set it to devnet.',
  bad_signature: 'The wallet signature did not match.',
  wallet_in_use: 'That wallet is already linked to another account.',
  solana_failed: 'Solana devnet did not accept it. Try again.',
  chain_clock_behind: 'The day only just changed on Solana. Try again in a few seconds.',
  transaction_not_confirmed: 'Devnet is slow. Check again in a moment.',
  elevenlabs_failed: 'The voice service refused the request. Check the ElevenLabs account.',
  rest_day: 'Today is the rest day. No milestone.',
  already_done: 'You have already done this one today.',
  not_started: 'Start the exercise first.',
  too_fast: 'That was faster than allowed. Keep going.',
  health_connect_required: 'A run has to come from Health Connect.',
  run_too_short: 'Health Connect does not show a long enough run today.',
  exercises_unfinished: 'Finish all five exercises first.',
  already_completed: 'You have already finished today.',
  week_settled: 'This week is already settled.',
  before_rest_day: 'The week can only be settled on the rest day.',
  nothing_to_claim: 'There is nothing to claim.',
  squad_full: 'This squad already has 8 members.',
  invalid_invite: 'That invite code does not match any squad.',
  already_pledged: 'You have already pledged this week.',
  after_deadline: 'This week is over. Settle it to start the next one.',
  before_deadline: 'The week is not over yet.',
  self_vouch: 'You cannot vouch for yourself.',
  reciprocal: 'They already vouched for you this week, so you cannot vouch back.',
  duplicate: 'You already vouched for them this week.',
  member_has_not_pledged: 'They need to pledge before anyone can vouch.',
  invalid_url: 'Enter a full web address starting with https://',
  no_plan_found: 'No workout or recipe was found on that page.',
  scrape_failed: 'That page could not be read.',
  firecrawl_api_key_not_configured: 'Plan import is not set up on the server yet.',
  elevenlabs_api_key_not_configured: 'The voice coach is not set up on the server yet.',
  elevenlabs_agent_id_not_configured: 'The voice coach is not set up on the server yet.',
};

export function errorText(err: unknown): string {
  const message =
    err instanceof Error ? err.message : ((err as { message?: string })?.message ?? String(err));
  return MESSAGES[message] ?? message;
}
