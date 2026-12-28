//! End to end: authorisations signed by the JavaScript client, verified by the Soroban host
//! running the shipped quotelock.wasm.
extern crate std;
use super::*;
use ed25519_dalek::SigningKey;
use soroban_sdk::{contract, contractimpl, testutils::Ledger, xdr, Address, IntoVal};
use soroban_sdk::xdr::{Limits, ReadXdr};

const WASM: &[u8] = include_bytes!("../../../quotelock.wasm");
const CAP_WASM: &[u8] = include_bytes!("../../../capwallet.wasm");
const FIXTURES: &str = include_str!("fixtures.json");
const X: i128 = 10_000_000;

/// Stands in for the XLM token: the same auth requirement, a counter instead of balances.
#[contract]
struct Token;
#[contractimpl]
impl Token {
    pub fn transfer(e: Env, from: Address, _to: Address, amount: i128) {
        from.require_auth();
        let s = e.storage().instance();
        s.set(&0u32, &(s.get::<_, i128>(&0u32).unwrap_or(0) + amount));
    }
    pub fn approve(_e: Env, from: Address, _spender: Address, _amount: i128, _until: u32) { from.require_auth(); }
    pub fn moved(e: Env) -> i128 { e.storage().instance().get(&0u32).unwrap_or(0) }
}

fn at(e: &Env, n: u8) -> Address {
    Address::from_string_bytes(&Bytes::from_slice(e, stellar_strkey::Contract([n; 32]).to_string().as_bytes()))
}
fn fixture(name: &str) -> xdr::SorobanAuthorizationEntry {
    let key = std::format!("\"{name}\": \"");
    let from = FIXTURES.find(&key).expect(name) + key.len();
    let text = &FIXTURES[from..from + FIXTURES[from..].find('"').unwrap()];
    xdr::SorobanAuthorizationEntry::from_xdr_base64(text, Limits::none()).unwrap()
}
/// Submit one JavaScript-signed authorisation. Returns 0 if it went through, else the contract's rule number.
fn submit(e: &Env, name: &str) -> u32 {
    let entry = fixture(name);
    let xdr::SorobanAuthorizedFunction::ContractFn(call) = entry.root_invocation.function.clone() else { panic!() };
    let args: soroban_sdk::Vec<soroban_sdk::Val> = {
        let mut v = soroban_sdk::Vec::new(e);
        for a in call.args.iter() { v.push_back(soroban_sdk::Val::try_from_val(e, a).unwrap()); }
        v
    };
    e.set_auths(&[entry]);
    let fn_name = Symbol::new(e, call.function_name.0.to_utf8_string().unwrap().as_str());
    if e.try_invoke_contract::<soroban_sdk::Val, soroban_sdk::Error>(&at(e, 4), &fn_name, args).is_ok() { return 0; }
    for d in e.host().get_diagnostic_events().unwrap().0.iter().rev() {
        let xdr::ContractEventBody::V0(body) = &d.event.body;
        for topic in body.topics.iter() {
            if let xdr::ScVal::Error(xdr::ScError::Contract(n)) = topic { return *n; }
        }
    }
    panic!("{name} was refused without a rule number")
}

#[test]
fn javascript_signed_payments_against_the_shipped_wasm() {
    let e = Env::default();
    e.ledger().set_sequence_number(1000);
    e.ledger().set_network_id(e.crypto().sha256(&Bytes::from_slice(&e, b"Test SDF Network ; September 2015")).to_array());
    let public = |n: u8| BytesN::from_array(&e, &SigningKey::from_bytes(&[n; 32]).verifying_key().to_bytes());
    let (account, token) = (at(&e, 3), at(&e, 4));
    e.register_at(&token, Token, ());
    e.mock_all_auths();
    e.register_at(&account, WASM, (at(&e, 7), public(1), token.clone(), 20 * X));
    let () = e.invoke_contract(&account, &Symbol::new(&e, "set_seller"), (public(2), at(&e, 5), 2 * X, 10 * X).into_val(&e));
    let moved = || TokenClient::new(&e, &token).moved();

    for (refused, rule) in [("other_recipient", 3), ("other_amount", 3), ("unknown_seller", 2), ("expired", 4), ("over_price", 7), ("approve", 9)] {
        assert_eq!(submit(&e, refused), rule, "{refused}");
    }
    assert_eq!(moved(), 0);
    assert_eq!(submit(&e, "paid"), 0, "a correct payment was refused");
    assert_eq!(moved(), X);
    assert_eq!(submit(&e, "paid_again"), 5);
    assert_eq!(submit(&e, "same_request"), 6);
    assert_eq!(moved(), X);
}

/// The control for the testnet side-by-side run: the same client against a cap + allowlist wallet.
#[test]
fn a_cap_and_allowlist_wallet_pays_what_quotelock_refuses() {
    let e = Env::default();
    e.ledger().set_sequence_number(1000);
    e.ledger().set_network_id(e.crypto().sha256(&Bytes::from_slice(&e, b"Test SDF Network ; September 2015")).to_array());
    let agent = BytesN::from_array(&e, &SigningKey::from_bytes(&[1; 32]).verifying_key().to_bytes());
    let (wallet, token) = (at(&e, 8), at(&e, 4));
    e.register_at(&token, Token, ());
    e.mock_all_auths();
    e.register_at(&wallet, CAP_WASM, (agent, token.clone(), at(&e, 5), 2 * X, 20 * X));
    assert_eq!(submit(&e, "cap_stranger"), 2);
    assert_eq!(submit(&e, "cap_over"), 1);
    assert_eq!(submit(&e, "cap_overpay"), 0);
    assert_eq!(submit(&e, "cap_again"), 0);
    assert_eq!(TokenClient::new(&e, &token).moved(), X * 5 / 2);
}
