#!/usr/bin/env bash
# Build and test inside WSL/Linux. Builds in the Linux file system (much faster
# than /mnt/d) and copies the artefacts back to program/out/.
# Usage: bash program/build.sh [test|deploy]
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"

SRC="$(cd "$(dirname "$0")" && pwd)"
WORK="$HOME/squadfit-program"
mkdir -p "$WORK/target/deploy" "$SRC/out"
cp "$SRC/Anchor.toml" "$SRC/Cargo.toml" "$WORK/"
[ -f "$SRC/Cargo.lock" ] && cp "$SRC/Cargo.lock" "$WORK/"
rm -rf "$WORK/programs" && cp -r "$SRC/programs" "$WORK/"
cd "$WORK"

# The program's address is the public key of this keypair. Keep it out of git.
KEYPAIR=target/deploy/squadfit-keypair.json
[ -f "$KEYPAIR" ] || solana-keygen new --no-bip39-passphrase --silent -o "$KEYPAIR"
ID="$(solana-keygen pubkey "$KEYPAIR")"
sed -i "s/declare_id!(\"[^\"]*\")/declare_id!(\"$ID\")/" programs/squadfit/src/lib.rs
sed -i "s/^squadfit = \"[^\"]*\"/squadfit = \"$ID\"/" Anchor.toml
sed -i "s/declare_id!(\"[^\"]*\")/declare_id!(\"$ID\")/" "$SRC/programs/squadfit/src/lib.rs"
sed -i "s/^squadfit = \"[^\"]*\"/squadfit = \"$ID\"/" "$SRC/Anchor.toml"
echo "program id: $ID"

anchor build
cp target/deploy/squadfit.so target/idl/squadfit.json "$SRC/out/"
cp Cargo.lock "$SRC/"

if [ "${1:-}" = "test" ]; then
  cargo test
elif [ "${1:-}" = "deploy" ]; then
  solana program deploy --url devnet --program-id "$KEYPAIR" target/deploy/squadfit.so
fi
