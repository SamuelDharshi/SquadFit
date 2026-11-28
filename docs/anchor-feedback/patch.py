"""Applies the proposed fix to a copy of anchor-syn 1.2.2."""
import sys

path = sys.argv[1] + "/src/idl/accounts.rs"
src = open(path).read()


def edit(old, new):
    global src
    assert src.count(old) == 1, old[:60]
    src = src.replace(old, new)


# 1. Say which seed was dropped instead of discarding the error.
edit(
    """    let parse_default = |expr: &syn::Expr| parse_seed(expr, accounts);
""",
    """    let parse_default = |expr: &syn::Expr| {
        parse_seed(expr, accounts).map_err(|e| {
            // The IDL cannot describe this seed: clients must derive the address.
            eprintln!(
                "warning: IDL: `{}` has no PDA, seed `{}` cannot be described to clients",
                acc.ident,
                expr.to_token_stream().to_string().replace(' ', ""),
            );
            e
        })
    };
""",
)

# 2. Never paste a seed that reads an account or argument in as a constant.
edit(
    """fn parse_seed(seed: &syn::Expr, accounts: &AccountsStruct) -> Result<TokenStream> {
    let idl = get_idl_module_path();
    let args = accounts.instruction_args().unwrap_or_default();
""",
    """fn parse_seed(seed: &syn::Expr, accounts: &AccountsStruct) -> Result<TokenStream> {
    let idl = get_idl_module_path();
    let args = accounts.instruction_args().unwrap_or_default();
    let mut inputs = accounts.field_names();
    inputs.extend(args.keys().cloned());
    // A plain path such as `week.number.to_le_bytes()` is described below. Anything
    // that uses an input inside a call or brackets only has a value at run time.
    if let syn::Expr::MethodCall(call) = seed {
        if reads_inside(call.to_token_stream(), &inputs, false) {
            return Err(syn::Error::new_spanned(seed, "Seed is computed at run time"));
        }
    }
""",
)

edit(
    """/// SeedPath represents""",
    """/// Whether an account or argument name appears inside any brackets of `tokens`.
/// Names after `.` or `::` are fields, methods or paths, not inputs.
fn reads_inside(tokens: TokenStream, inputs: &[String], nested: bool) -> bool {
    use proc_macro2::TokenTree;
    let mut qualified = false;
    for token in tokens {
        match token {
            TokenTree::Group(group) => {
                if reads_inside(group.stream(), inputs, true) {
                    return true;
                }
                qualified = false;
            }
            TokenTree::Ident(ident) => {
                if nested && !qualified && inputs.iter().any(|name| ident == name) {
                    return true;
                }
                qualified = false;
            }
            TokenTree::Punct(punct) => qualified = matches!(punct.as_char(), '.' | ':'),
            TokenTree::Literal(_) => qualified = false,
        }
    }
    false
}

/// SeedPath represents""",
)

if "ToTokens" not in src:
    src = "use quote::ToTokens;\n" + src
open(path, "w").write(src)
print("patched")
