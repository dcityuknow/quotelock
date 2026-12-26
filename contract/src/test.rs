use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{auth::ContractContext, testutils::{Address as _, Ledger}, vec, IntoVal};

struct T { e: Env, id: Address, token: Address, to: Address, agent: SigningKey, seller: SigningKey }
fn pk(e: &Env, k: &SigningKey) -> BytesN<32> { BytesN::from_array(e, &k.verifying_key().to_bytes()) }
fn setup() -> T {
    let e = Env::default(); e.mock_all_auths(); e.ledger().set_sequence_number(1000);
    let (agent, seller) = (SigningKey::from_bytes(&[1; 32]), SigningKey::from_bytes(&[2; 32]));
    let (owner, token, to) = (Address::generate(&e), Address::generate(&e), Address::generate(&e));
    let id = e.register(QuoteLock, (owner, pk(&e, &agent), token.clone(), 25i128));
    QuoteLockClient::new(&e, &id).set_seller(&pk(&e, &seller), &to, &10);
    T { e, id, token, to, agent, seller }
}
/// Sign a quote for `quoted`, then try to authorize a transfer of `sent`.
fn pay(t: &T, n: u8, req: u8, quoted: i128, sent: i128) -> Result<(), Error> {
    let e = &t.e;
    let q = Quote { seller: pk(e, &t.seller), pay_to: t.to.clone(), token: t.token.clone(), amount: quoted,
        request: BytesN::from_array(e, &[req; 32]), expires: e.ledger().sequence() + 20, id: BytesN::from_array(e, &[n; 32]) };
    let qh = e.crypto().sha256(&q.clone().to_xdr(e)).to_array();
    let payload = BytesN::from_array(e, &[n; 32]);
    let mut m = Bytes::from_array(e, &[n; 32]); m.append(&Bytes::from_array(e, &qh));
    let d = e.crypto().sha256(&m).to_array();
    let sig = Sig { quote: q, agent_sig: BytesN::from_array(e, &t.agent.sign(&d).to_bytes()),
        seller_sig: BytesN::from_array(e, &t.seller.sign(&qh).to_bytes()) };
    let ctx = vec![e, Context::Contract(ContractContext { contract: t.token.clone(), fn_name: Symbol::new(e, "transfer"),
        args: (t.id.clone(), t.to.clone(), sent).into_val(e) })];
    e.try_invoke_contract_check_auth::<Error>(&t.id, &payload, sig.into_val(e), &ctx).map_err(|x| x.unwrap())
}
#[test] fn pays_exact_quote() { assert_eq!(pay(&setup(), 1, 1, 10, 10), Ok(())); }
#[test] fn rejects_changed_amount() { assert_eq!(pay(&setup(), 1, 1, 5, 9), Err(Error::Mismatch)); }
#[test] fn rejects_over_price() { assert_eq!(pay(&setup(), 1, 1, 11, 11), Err(Error::OverPrice)); }
#[test] fn rejects_replay_and_retry() {
    let t = setup(); pay(&t, 1, 1, 5, 5).unwrap();
    assert_eq!(pay(&t, 1, 2, 5, 5), Err(Error::QuoteUsed));
    assert_eq!(pay(&t, 2, 1, 5, 5), Err(Error::DuplicateRequest));
}
#[test] fn enforces_daily_budget() {
    let t = setup(); pay(&t, 1, 1, 10, 10).unwrap(); pay(&t, 2, 2, 10, 10).unwrap();
    assert_eq!(pay(&t, 3, 3, 10, 10), Err(Error::OverDaily));
}
#[test] fn revoke_stops_agent() {
    let t = setup(); QuoteLockClient::new(&t.e, &t.id).revoke();
    assert_eq!(pay(&t, 1, 1, 5, 5), Err(Error::Revoked));
}
/// The JavaScript client must encode a quote byte for byte like the contract does.
#[test] fn javascript_encoding_matches() {
    let e = Env::default();
    let addr = |n: u8| Address::from_string(&soroban_sdk::String::from_str(&e, match n { 3 => "CABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3", _ => "CACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAINCW" }));
    let b = |n: u8| BytesN::from_array(&e, &[n; 32]);
    let q = Quote { seller: b(2), pay_to: addr(3), token: addr(4), amount: 5, request: b(5), expires: 1020, id: b(6) };
    let got = q.to_xdr(&e);
    let want = "0000001100000001000000070000000f00000006616d6f756e7400000000000a000000000000000000000000000000050000000f00000007657870697265730000000003000003fc0000000f00000002696400000000000d0000002006060606060606060606060606060606060606060606060606060606060606060000000f000000067061795f746f0000000000120000000103030303030303030303030303030303030303030303030303030303030303030000000f0000000772657175657374000000000d0000002005050505050505050505050505050505050505050505050505050505050505050000000f0000000673656c6c657200000000000d0000002002020202020202020202020202020202020202020202020202020202020202020000000f00000005746f6b656e00000000000012000000010404040404040404040404040404040404040404040404040404040404040404";
    assert_eq!(got.len() as usize, want.len() / 2);
    for (i, x) in got.iter().enumerate() { assert_eq!(x, u8::from_str_radix(&want[i * 2..i * 2 + 2], 16).unwrap()); }
}
