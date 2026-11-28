#!/usr/bin/env bash
# Build and test inside WSL/Linux. Builds in the Linux file system (much faster
# than /mnt/d) and copies the artefacts back to program/out/.
# Usage: bash program/build.sh [test]
set -euo pipefail
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$PATH"

SRC="$(cd "$(dirname "$0")" && pwd)"
WORK="$HOME/squadfit-program"
mkdir -p "$WORK/target/deploy" "$SRC/out"
cp "$SRC/Anchor.toml" "$SRC/Cargo.toml" "$WORK/"
[ -f "$SRC/Cargo.lock" ] && cp "$SRC/Cargo.lock" "$WORK/"
rm -rf "$WORK/programs" && cp -r "$SRC/programs" "$WORK/"
cd "$WORK"

# Each program's address is the public key of its keypair. Keep them out of git.
for NAME in squadfit squads teams; do
  KEYPAIR="target/deploy/$NAME-keypair.json"
  [ -f "$KEYPAIR" ] || solana-keygen new --no-bip39-passphrase --silent -o "$KEYPAIR"
  ID="$(solana-keygen pubkey "$KEYPAIR")"
  for FILE in "programs/$NAME/src/lib.rs" "$SRC/programs/$NAME/src/lib.rs"; do
    sed -i "s/declare_id!(\"[^\"]*\")/declare_id!(\"$ID\")/" "$FILE"
  done
  for FILE in Anchor.toml "$SRC/Anchor.toml"; do
    grep -q "^$NAME = " "$FILE" || sed -i "/^\[programs.devnet\]/a $NAME = \"\"" "$FILE"
    sed -i "s/^$NAME = \"[^\"]*\"/$NAME = \"$ID\"/" "$FILE"
  done
  echo "$NAME program id: $ID"
done

anchor build
cp target/deploy/*.so target/idl/*.json "$SRC/out/"
cp Cargo.lock "$SRC/"

if [ "${1:-}" = "test" ]; then
  cargo test
fi
