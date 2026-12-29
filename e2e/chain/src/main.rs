//! Test double for the testnet: the real Soroban host running the committed wasm, one command per stdin line.
//! The token is a stand-in (balances and `require_auth` only), owner calls are not signature-checked,
//! and there are no fees. Contract accounts are authorised for real, by their own wasm.
use soroban_sdk::{contract, contractimpl, contracttype, testutils::{EnvTestConfig, Ledger},
    xdr::{self, Limits, ReadXdr, WriteXdr}, Address, Bytes, Env, Symbol, TryFromVal, Val, Vec as SVec};
use std::io::{BufRead, Write};

#[contracttype]
pub enum Key { Balance(Address) }

#[contract]
pub struct Token;

#[contractimpl]
impl Token {
    pub fn mint(e: Env, to: Address, amount: i128) {
        let total = Self::balance(e.clone(), to.clone()) + amount;
        e.storage().persistent().set(&Key::Balance(to), &total);
    }
    pub fn transfer(e: Env, from: Address, to: Address, amount: i128) {
        from.require_auth();
        let held = Self::balance(e.clone(), from.clone());
        if amount < 0 || held < amount { panic!("balance") }
        e.storage().persistent().set(&Key::Balance(from), &(held - amount));
        Self::mint(e, to, amount);
    }
    pub fn approve(_e: Env, from: Address, _spender: Address, _amount: i128, _until: u32) { from.require_auth(); }
    pub fn balance(e: Env, of: Address) -> i128 { e.storage().persistent().get(&Key::Balance(of)).unwrap_or(0) }
}

const QUIET: EnvTestConfig = EnvTestConfig { capture_snapshot_at_drop: false };

struct Chain { env: Env, tokens: std::vec::Vec<String>, sequence: u32, timestamp: u64 }

fn address(e: &Env, s: &str) -> Address { Address::from_string_bytes(&Bytes::from_slice(e, s.as_bytes())) }
fn value(e: &Env, base64: &str) -> Val {
    Val::try_from_val(e, &xdr::ScVal::from_xdr_base64(base64, Limits::none()).unwrap()).unwrap()
}
fn set_ledger(e: &Env, sequence: u32, timestamp: u64) {
    let network = e.crypto().sha256(&Bytes::from_slice(e, b"Test SDF Network ; September 2015")).to_array();
    e.ledger().with_mut(|l| {
        l.sequence_number = sequence; l.timestamp = timestamp; l.network_id = network;
        l.min_persistent_entry_ttl = 1_000_000; l.min_temp_entry_ttl = 16; l.max_entry_ttl = 2_000_000;
    });
}

/// `<contract> <function> <auth entry, or - to skip the check> <args...>` -> `ok <value>` or `err <rule>`.
fn invoke(e: &Env, p: &[&str]) -> String {
    let mut args: SVec<Val> = SVec::new(e);
    for a in &p[3..] { args.push_back(value(e, a)); }
    if p[2] == "-" { e.mock_all_auths(); }
    else { e.set_auths(&[xdr::SorobanAuthorizationEntry::from_xdr_base64(p[2], Limits::none()).unwrap()]); }
    let seen = e.host().get_diagnostic_events().unwrap().0.len();
    if let Ok(Ok(v)) = e.try_invoke_contract::<Val, soroban_sdk::Error>(&address(e, p[0]), &Symbol::new(e, p[1]), args) {
        return format!("ok {}", xdr::ScVal::try_from_val(e, &v).unwrap().to_xdr_base64(Limits::none()).unwrap());
    }
    let events = e.host().get_diagnostic_events().unwrap().0;
    let new = if seen <= events.len() { &events[seen..] } else { &events[..] };
    for d in new.iter().rev() {
        let xdr::ContractEventBody::V0(body) = &d.event.body;
        for topic in body.topics.iter() {
            if let xdr::ScVal::Error(xdr::ScError::Contract(rule)) = topic { return format!("err {rule}"); }
        }
    }
    "err 0".into()
}

fn command(chain: &mut Chain, p: &[&str]) -> String {
    set_ledger(&chain.env, chain.sequence, chain.timestamp);
    match p[0] {
        "ledger" => { chain.sequence = p[1].parse().unwrap(); chain.timestamp = p[2].parse().unwrap(); "ok".into() }
        "token" => { chain.env.register_at(&address(&chain.env, p[1]), Token, ()); chain.tokens.push(p[1].into()); "ok".into() }
        "create" => {
            let e = &chain.env;
            e.mock_all_auths();
            let wasm = std::fs::read(p[2]).unwrap();
            let mut args: SVec<Val> = SVec::new(e);
            for a in &p[3..] { args.push_back(value(e, a)); }
            e.register_at(&address(e, p[1]), wasm.as_slice(), args);
            "ok".into()
        }
        "invoke" => invoke(&chain.env, &p[1..]),
        // A simulation runs on a copy, so it leaves no trace.
        "sim" => {
            let mut copy = Env::from_snapshot(chain.env.to_snapshot());
            copy.set_config(QUIET);
            set_ledger(&copy, chain.sequence, chain.timestamp);
            for t in &chain.tokens { copy.register_at(&address(&copy, t), Token, ()); }
            invoke(&copy, &p[1..])
        }
        other => format!("err 0 unknown command {other}"),
    }
}

fn main() {
    let mut chain = Chain { env: Env::new_with_config(QUIET), tokens: vec![], sequence: 1000, timestamp: 0 };
    for line in std::io::stdin().lock().lines() {
        let line = line.unwrap();
        let parts: std::vec::Vec<&str> = line.split(' ').collect();
        let out = std::panic::catch_unwind(std::panic::AssertUnwindSafe(|| command(&mut chain, &parts)))
            .unwrap_or_else(|_| "err 0 panic".into());
        println!("{out}");
        std::io::stdout().flush().unwrap();
    }
}
