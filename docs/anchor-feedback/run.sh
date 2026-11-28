#!/usr/bin/env bash
# Reproduces the bug, then repeats with the patched anchor-syn.
export PATH="$HOME/.cargo/bin:$HOME/.local/share/solana/install/active_release/bin:$HOME/.avm/bin:$PATH"
SRC=/mnt/d/solana
W="$HOME/anchor-repro"
rm -rf "$W" && mkdir -p "$W/programs/repro/src"
cp "$HOME/squadfit-program/Anchor.toml" "$HOME/squadfit-program/Cargo.toml" "$HOME/squadfit-program/Cargo.lock" "$W/"
sed 's/^name = "teams"/name = "repro"/' "$HOME/squadfit-program/programs/teams/Cargo.toml" > "$W/programs/repro/Cargo.toml"
cp "$SRC/docs/anchor-feedback/repro.rs" "$W/programs/repro/src/lib.rs"
cd "$W" || exit 1
export CARGO_TARGET_DIR="$HOME/squadfit-program/target-repro"

without_call() {
  python3 - <<'PY'
import re
p = "programs/repro/src/lib.rs"
s = open(p).read()
s = re.sub(r"    pub fn call_seed.*?\n    }\n\n", "", s, flags=re.S)
s = re.sub(r"/// A seed that calls a function.*?(?=/// A seed that does arithmetic)", "", s, flags=re.S)
open(p, "w").write(s)
PY
}
report() {
  python3 -c "
import json
for ix in json.load(open('/tmp/repro.json'))['instructions']:
    for a in ix['accounts']:
        if a['name'] in ('season','next'):
            print('  ', ix['name'], a['name'], 'PDA in IDL' if 'pda' in a else 'NO PDA IN IDL')
"
}
idl() { rm -f /tmp/repro.json; anchor idl build -o /tmp/repro.json > /tmp/repro.log 2>&1; echo "  exit $?"; grep -E "^error|-->|warning: IDL" /tmp/repro.log | head -8; [ -f /tmp/repro.json ] && report; }
cd programs/repro || exit 1

echo "== 1. stock anchor-syn, both seeds"; idl
cp src/lib.rs /tmp/repro-both.rs
echo "== 2. stock anchor-syn, arithmetic seed only"; (cd "$W" && without_call); idl

echo "== patching"
ANCHOR_SYN=$(ls -d "$HOME"/.cargo/registry/src/*/anchor-syn-1.2.2 | head -1)
rm -rf "$W/anchor-syn" && cp -r "$ANCHOR_SYN" "$W/anchor-syn"
python3 "$SRC/docs/anchor-feedback/patch.py" "$W/anchor-syn" || exit 1
diff -u "$ANCHOR_SYN/src/idl/accounts.rs" "$W/anchor-syn/src/idl/accounts.rs" \
  | sed "1s|.*|--- a/lang/syn/src/idl/accounts.rs|; 2s|.*|+++ b/lang/syn/src/idl/accounts.rs|" \
  > "$SRC/docs/anchor-feedback/anchor-syn-1.2.2.patch"
printf '\n[patch.crates-io]\nanchor-syn = { path = "%s/anchor-syn" }\n' "$W" >> "$W/Cargo.toml"

echo "== 3. patched, both seeds"; cp /tmp/repro-both.rs src/lib.rs; idl
