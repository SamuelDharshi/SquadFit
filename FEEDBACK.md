# Sponsor feedback: Anchor pastes runtime seeds into its IDL builder, or drops them silently

**Stack:** Solana · Anchor 1.2.2 (`anchor-syn` 1.2.2) · found while building SquadFit, 28 November 2026

## Summary

An Anchor program can use any Rust expression as a PDA seed. The IDL (the interface file every
client is generated from) can only describe a few of them. When it meets one it cannot describe,
Anchor does one of two things, and neither is what its own documentation promises:

| Seed in the program | On-chain build | IDL build |
| --- | --- | --- |
| `&first_week(&week).to_le_bytes()` | compiles | **fails**: `cannot find value `week` in this scope` |
| `&(previous.number + 1).to_le_bytes()` | compiles | succeeds, **PDA silently missing** |

We hit both in one program, in one afternoon. We reproduced them in 48 lines, wrote a patch to
`anchor-syn`, and checked that it leaves a real program's IDL unchanged.

**This is a known area.** Two open pull requests each address one half (see
[Prior work](#prior-work)). What we add is one change that covers both, names the dropped seed,
and a design for closing the gap properly.

## The pain point

- The **failure** points at a line of ordinary, valid Rust that has just compiled. Nothing mentions
  the IDL, seeds being unsupported, or what to change. It looks like a compiler bug.
- The **silence** is worse. Everything builds and tests pass in Rust. The problem appears later, in
  the client, as an account it can no longer derive, far from the seed that caused it.
- Both land on the people Anchor exists to help: someone doing something slightly less ordinary,
  such as numbering weeks or seasons.

How it hit us:

1. `seeds = [b"season", &first_week_of_season(&week).to_le_bytes()]` broke the IDL build. We changed
   our **on-chain account layout** to store `first_week`, purely to satisfy the generator.
2. `start_week` derives the next week with `previous.number + 1`. Its address was missing from our
   IDL and **we did not know** until the patch below printed it.

## Reproduce it

[`docs/anchor-feedback/repro.rs`](docs/anchor-feedback/repro.rs) is a whole program.
[`docs/anchor-feedback/run.sh`](docs/anchor-feedback/run.sh) runs it with stock and patched
`anchor-syn` (the script expects our WSL layout; adjust the paths).

```text
== 1. stock anchor-syn, both seeds
error[E0425]: cannot find value `week` in this scope
  --> programs/repro/src/lib.rs:37:57

== 2. stock anchor-syn, arithmetic seed only
   exit 0
   math_seed next NO PDA IN IDL          <- no warning of any kind
```

## Root cause

All of it is in `lang/syn/src/idl/accounts.rs`.

**1. The fallback assumes "unrecognised" means "constant".** `parse_seed` splits the seed's *text*
on `.` and takes the first piece as a name. For `first_week(&week).to_le_bytes()` that "name" is
`first_week (& week) `, which matches no account or argument, so the last branch runs:

```rust
} else {
    Ok(quote! {
        #idl::IdlSeed::Const(#idl::IdlSeedConst { value: #seed.into() })
    })
}
```

`#seed` copies the expression into a generated function that has no accounts in it. Hence
`cannot find value`.

**2. Errors are thrown away.** `SeedPath::new` correctly rejects arithmetic, but `get_pda` collects
the results with `.ok()`:

```rust
.and_then(|seeds| seeds.collect::<Result<Vec<_>>>().ok())
```

One bad seed removes the whole PDA, and the error message is discarded.

**3. The documented contract is not met.** The comment above `parse_seed` says that when a seed is
missed, the seeds are treated as empty "and so clients will simply fail to automatically populate
the PDA accounts". In case 1 the build breaks instead. The comment also asks the reader to act "if
you see a warning log"; in case 2 there is none.

**The design issue underneath:** the generator has only two answers, *described* or *nothing*, and
decides by matching strings. "I cannot describe this" is never a first-class result.

## What could have been done

1. **Walk the syntax tree, not the text.** `syn` has already parsed the expression. If any part
   reads an account or argument that the IDL cannot express, say so.
2. **Make the fallback safe.** Unknown should mean *unresolved*, never *constant*.
3. **Never discard the reason.** Print the account and the seed.
4. **Record it in the IDL**, so clients can give a useful error.

## Our fix

[`docs/anchor-feedback/anchor-syn-1.2.2.patch`](docs/anchor-feedback/anchor-syn-1.2.2.patch), two
changes:

- Before anything is treated as a path or constant, check whether an account or argument name appears
  **inside brackets** (a call or a parenthesised expression). If so, the seed is unresolved.
- When a seed is unresolved, print which account and which seed.

```text
== 3. patched, both seeds
   exit 0
warning: IDL: `season` has no PDA, seed `&first_week(&week).to_le_bytes()` cannot be described to clients
warning: IDL: `next` has no PDA, seed `&(previous.number+1).to_le_bytes()` cannot be described to clients
```

### What we verified

| Check | Result |
| --- | --- |
| Stock Anchor, function-call seed | IDL build fails |
| Stock Anchor, arithmetic seed | PDA missing, no warning |
| Patched, both seeds | IDL builds, two warnings |
| Patched, our real teams program (14 instructions) | instructions, accounts, types, errors and events **identical** to stock |
| Same run | warned about `start_week`'s missing PDA |

### What the patch does not do

- It does not *resolve* these seeds. Clients still derive those two addresses by hand.
- A method on an account used as a seed, such as `week.derive().as_ref()`, is still read as the
  field path `week`. Fixing that needs the syntax-tree rewrite below.
- Warnings printed from a macro can repeat between builds, and tooling may hide them.
- It is tested on 1.2.2, not on the current `master` branch.

## The near-perfect solution

Replace the string splitting with one visitor over the `syn` expression that returns exactly one of:

```rust
enum Seed {
    Const(Expr),                         // safe to evaluate at IDL build time
    Arg(Path),                           // an instruction argument or a field of one
    Account(Path),                       // an account key or field
    Unresolved { source: String, why: Why }, // anything else, on purpose
}
```

and carry the last case through to clients:

```json
{ "name": "next",
  "unresolvedSeeds": ["&(previous.number+1).to_le_bytes()"] }
```

A generated client could then say *"`next` must be passed in: its seed `previous.number + 1` cannot
be derived automatically"* instead of *"account not provided"*. A later step could support the common
arithmetic case (`field + constant`) as its own IDL seed kind, which covers counters such as ours.

Putting this in a new field, rather than inside `pda`, matters: an older client would try to read
seeds from `pda`, whereas it can ignore a field it does not know. That would need testing across
client versions.

## Prior work

Checked on 28 November 2026. We did not discover this class of problem, and say so plainly.

| Item | What it covers | State when checked |
| --- | --- | --- |
| [PR #5258](https://github.com/otter-sec/anchor/pull/5258) | Leaves function-call seeds unresolved, so the build no longer fails | Open |
| [PR #4081](https://github.com/otter-sec/anchor/pull/4081) | Warns when a PDA is skipped | Open |
| [Issue #3947](https://github.com/solana-foundation/anchor/issues/3947) | A related seed failure with a different cause | Closed |

Our suggestion to maintainers: merge the two together, then add the `unresolved` marker so the
information reaches the client and not only the build log.

## Our workaround in SquadFit

- Stored `first_week` on the `Week` account so the seed is a plain field.
- Our client derives every address itself
  ([`teams-program.js`](supabase/functions/_shared/teams-program.js)), and a script checks each
  instruction's accounts against the IDL.

## Smaller notes from the same build

Observations from our own runs, without a fix attached.

- **Public devnet RPC and program deploys.** With `solana program deploy --use-rpc`, a 319 KB
  program was still uploading after 46 minutes of `429 Too Many Requests`. Restarted without that
  flag, reusing the same buffer, it completed. The CLI could pace itself, show progress, or suggest
  dropping the flag.
- **ElevenLabs.** On a free account, our text-to-speech and conversation requests were rejected with
  `detected_unusual_activity`, which stopped the voice coach during the build. A warning in the
  dashboard before requests start failing would have saved us time.
- **Expo / React Native on Windows.** Building the Android app failed when the SDK path had a space,
  and again on long file paths. We fixed it with a directory junction and a config plugin that swaps
  in a newer `ninja` ([`with-ninja-path.js`](app/plugins/with-ninja-path.js)).
