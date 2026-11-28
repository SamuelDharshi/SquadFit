// Minimal reproduction, Anchor 1.2.2. Both account structs compile on-chain.
//
//   anchor idl build        fails because of `CallSeed`
//   (remove `call_seed`)    succeeds, but `MathSeed.next` has no PDA in the IDL
use anchor_lang::prelude::*;

declare_id!("4eDLALDSrwJj5eCykTbVjJptadBP6jEkcKhksehzUYVo");

#[program]
pub mod repro {
    use super::*;

    pub fn call_seed(_ctx: Context<CallSeed>) -> Result<()> {
        Ok(())
    }

    pub fn math_seed(_ctx: Context<MathSeed>) -> Result<()> {
        Ok(())
    }
}

fn first_week(week: &Week) -> u32 {
    week.number - (week.number - 1) % 4
}

#[account]
#[derive(InitSpace)]
pub struct Week {
    pub number: u32,
}

/// A seed that calls a function on an account.
#[derive(Accounts)]
pub struct CallSeed<'info> {
    pub week: Account<'info, Week>,
    /// CHECK: reproduction only
    #[account(seeds = [b"season".as_ref(), &first_week(&week).to_le_bytes()], bump)]
    pub season: UncheckedAccount<'info>,
}

/// A seed that does arithmetic on an account field.
#[derive(Accounts)]
pub struct MathSeed<'info> {
    pub previous: Account<'info, Week>,
    /// CHECK: reproduction only
    #[account(seeds = [b"week".as_ref(), &(previous.number + 1).to_le_bytes()], bump)]
    pub next: UncheckedAccount<'info>,
}
