extern crate std;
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
    QuoteLockClient::new(&e, &id).set_seller(&pk(&e, &seller), &to, &10, &1_000);
    T { e, id, token, to, agent, seller }
}
struct Case { quote: Quote, to: Address, sent: i128, token: Address, fn_name: &'static str, agent: SigningKey, seller: SigningKey, copies: u32 }
/// A valid payment of `amount`; tests change one thing and expect a refusal.
fn case(t: &T, n: u8, req: u8, amount: i128) -> Case {
    let e = &t.e;
    let b = |x: u8| BytesN::from_array(e, &[x; 32]);
    let quote = Quote { buyer: t.id.clone(), seller: pk(e, &t.seller), pay_to: t.to.clone(), token: t.token.clone(), amount,
        request: b(req), response: b(9), expires: e.ledger().sequence() + 20, id: b(n) };
    Case { quote, to: t.to.clone(), sent: amount, token: t.token.clone(), fn_name: "transfer",
        agent: t.agent.clone(), seller: t.seller.clone(), copies: 1 }
}
/// Run `__check_auth`. A bad signature surfaces as a host error.
fn check(t: &T, c: Case) -> Result<(), Result<Error, soroban_sdk::InvokeError>> {
    let e = &t.e;
    let mut signed = Bytes::from_slice(e, DOMAIN); signed.append(&c.quote.clone().to_xdr(e));
    let qh = e.crypto().sha256(&signed).to_array();
    let payload = BytesN::from_array(e, &[7; 32]);
    let mut m = Bytes::from_array(e, &[7; 32]); m.append(&Bytes::from_array(e, &qh));
    let d = e.crypto().sha256(&m).to_array();
    let sig = Sig { quote: c.quote, agent_sig: BytesN::from_array(e, &c.agent.sign(&d).to_bytes()),
        seller_sig: BytesN::from_array(e, &c.seller.sign(&qh).to_bytes()) };
    let one = Context::Contract(ContractContext { contract: c.token, fn_name: Symbol::new(e, c.fn_name),
        args: (t.id.clone(), c.to, c.sent).into_val(e) });
    let mut ctx = vec![e];
    for _ in 0..c.copies { ctx.push_back(one.clone()); }
    e.try_invoke_contract_check_auth::<Error>(&t.id, &payload, sig.into_val(e), &ctx)
}
fn pay(t: &T, n: u8, req: u8, quoted: i128, sent: i128) -> Result<(), Error> {
    let mut c = case(t, n, req, quoted); c.sent = sent;
    check(t, c).map_err(|x| x.unwrap())
}
fn refused(change: impl FnOnce(&T, &mut Case), want: Error) {
    let t = setup(); let mut c = case(&t, 1, 1, 5); change(&t, &mut c);
    assert_eq!(check(&t, c), Err(Ok(want)));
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
#[test] fn price_cap_is_inclusive() { assert_eq!(pay(&setup(), 1, 1, 10, 10), Ok(())); }
#[test] fn rejects_zero_and_negative() {
    refused(|_, c| { c.quote.amount = 0; c.sent = 0; }, Error::OverPrice);
    refused(|_, c| { c.quote.amount = -1; c.sent = -1; }, Error::OverPrice);
}
#[test] fn rejects_quote_for_another_wallet() { refused(|t, c| c.quote.buyer = Address::generate(&t.e), Error::Mismatch); }
#[test] fn rejects_other_recipient() { refused(|t, c| c.to = Address::generate(&t.e), Error::Mismatch); }
#[test] fn rejects_recipient_not_registered_for_seller() {
    refused(|t, c| { let x = Address::generate(&t.e); c.to = x.clone(); c.quote.pay_to = x; }, Error::Mismatch);
}
#[test] fn rejects_other_token_function_or_extra_calls() {
    refused(|t, c| c.token = Address::generate(&t.e), Error::BadContext);
    refused(|_, c| c.fn_name = "approve", Error::BadContext);
    refused(|_, c| c.fn_name = "transfer_from", Error::BadContext);
    refused(|_, c| c.fn_name = "burn", Error::BadContext);
    refused(|_, c| c.copies = 2, Error::BadContext);
    refused(|_, c| c.copies = 0, Error::BadContext);
}
#[test] fn rejects_wrong_signatures() {
    for wrong_agent in [true, false] {
        let t = setup(); let mut c = case(&t, 1, 1, 5);
        // Sign with an outsider's key while the quote still names the registered seller.
        if wrong_agent { c.agent = SigningKey::from_bytes(&[8; 32]) } else { c.seller = SigningKey::from_bytes(&[8; 32]) }
        assert!(check(&t, c).is_err());
    }
}
#[test] fn quote_lifetime_bounds() {
    refused(|_, c| c.quote.expires = 999, Error::Expired);
    refused(|_, c| c.quote.expires = 1000 + MAX_QUOTE_LIFE + 1, Error::Expired);
    for expires in [1000, 1000 + MAX_QUOTE_LIFE] {
        let t = setup(); let mut c = case(&t, 1, 1, 5); c.quote.expires = expires;
        assert_eq!(check(&t, c), Ok(()));
    }
}
#[test] fn retry_window_edges() {
    let t = setup(); pay(&t, 1, 1, 5, 5).unwrap();
    t.e.ledger().set_sequence_number(1000 + RETRY_WINDOW - 1);
    assert_eq!(pay(&t, 2, 1, 5, 5), Err(Error::DuplicateRequest));
    t.e.ledger().set_sequence_number(1000 + RETRY_WINDOW);
    assert_eq!(pay(&t, 3, 1, 5, 5), Ok(()));
}
#[test] fn daily_budget_resets_next_utc_day() {
    let t = setup(); pay(&t, 1, 1, 10, 10).unwrap(); pay(&t, 2, 2, 10, 10).unwrap(); pay(&t, 3, 3, 5, 5).unwrap();
    assert_eq!(pay(&t, 4, 4, 1, 1), Err(Error::OverDaily));
    t.e.ledger().set_timestamp(86_400);
    assert_eq!(pay(&t, 5, 5, 10, 10), Ok(()));
}
#[test] fn rejects_unregistered_seller() {
    refused(|t, c| { c.seller = SigningKey::from_bytes(&[8; 32]); c.quote.seller = pk(&t.e, &c.seller); }, Error::UnknownSeller);
}
fn client(t: &T) -> QuoteLockClient<'_> { QuoteLockClient::new(&t.e, &t.id) }
#[test] fn seller_budget_is_separate_from_the_total() {
    let t = setup(); client(&t).set_seller(&pk(&t.e, &t.seller), &t.to, &10, &12);
    pay(&t, 1, 1, 10, 10).unwrap();
    assert_eq!(pay(&t, 2, 2, 3, 3), Err(Error::SellerBudget));
    pay(&t, 3, 3, 2, 2).unwrap();
    t.e.ledger().set_timestamp(86_400);
    assert_eq!(pay(&t, 4, 4, 10, 10), Ok(()));
}
#[test] fn same_path_at_another_seller_is_a_different_request() {
    let t = setup(); pay(&t, 1, 1, 5, 5).unwrap();
    let mut other = case(&t, 2, 1, 5);
    other.seller = SigningKey::from_bytes(&[9; 32]); other.quote.seller = pk(&t.e, &other.seller);
    client(&t).set_seller(&other.quote.seller, &t.to, &10, &1_000);
    assert!(check(&t, other).is_ok());
}
#[test] fn owner_can_remove_a_seller() {
    let t = setup(); client(&t).remove_seller(&pk(&t.e, &t.seller));
    assert_eq!(pay(&t, 1, 1, 5, 5), Err(Error::UnknownSeller));
}
#[test] fn owner_can_change_the_daily_budget() {
    let t = setup(); client(&t).set_daily(&4);
    assert_eq!(pay(&t, 1, 1, 5, 5), Err(Error::OverDaily));
    client(&t).set_daily(&5);
    assert_eq!(pay(&t, 1, 1, 5, 5), Ok(()));
}
#[test] fn owner_changes_emit_events() {
    use soroban_sdk::{testutils::Events as _, Event};
    let t = setup(); let key = pk(&t.e, &t.seller);
    client(&t).set_seller(&key, &t.to, &10, &100);
    assert_eq!(t.e.events().all(), std::vec![SellerUpdated { seller: key.clone(), active: true }.to_xdr(&t.e, &t.id)]);
    client(&t).remove_seller(&key);
    assert_eq!(t.e.events().all(), std::vec![SellerUpdated { seller: key, active: false }.to_xdr(&t.e, &t.id)]);
    client(&t).revoke();
    assert_eq!(t.e.events().all(), std::vec![AgentRevoked {}.to_xdr(&t.e, &t.id)]);
}
#[test] fn payment_check_emits_no_events() {
    use soroban_sdk::testutils::Events as _;
    let t = setup(); pay(&t, 1, 1, 5, 5).unwrap();
    assert!(t.e.events().all().events().is_empty());
}
#[test] fn refused_payment_changes_no_budget() {
    let t = setup(); client(&t).set_daily(&10);
    assert_eq!(pay(&t, 1, 1, 5, 9), Err(Error::Mismatch));
    assert_eq!(pay(&t, 1, 1, 10, 10), Ok(()));
}
#[test] fn rejects_quote_signed_without_the_domain_prefix() {
    let t = setup(); let e = &t.e; let c = case(&t, 1, 1, 5);
    let qh = e.crypto().sha256(&c.quote.clone().to_xdr(e)).to_array();
    let payload = BytesN::from_array(e, &[7; 32]);
    let mut m = Bytes::from_array(e, &[7; 32]); m.append(&Bytes::from_array(e, &qh));
    let sig = Sig { quote: c.quote, agent_sig: BytesN::from_array(e, &c.agent.sign(&e.crypto().sha256(&m).to_array()).to_bytes()),
        seller_sig: BytesN::from_array(e, &c.seller.sign(&qh).to_bytes()) };
    let ctx = vec![e, Context::Contract(ContractContext { contract: c.token, fn_name: Symbol::new(e, "transfer"),
        args: (t.id.clone(), c.to, c.sent).into_val(e) })];
    assert!(e.try_invoke_contract_check_auth::<Error>(&t.id, &payload, sig.into_val(e), &ctx).is_err());
}
/// The JavaScript client must encode a quote byte for byte like the contract does.
#[test] fn javascript_encoding_matches() {
    let e = Env::default();
    let addr = |n: u8| Address::from_string(&soroban_sdk::String::from_str(&e, match n { 3 => "CABQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGAYDAMBQGCK3", _ => "CACAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAIBAEAQCAINCW" }));
    let b = |n: u8| BytesN::from_array(&e, &[n; 32]);
    let q = Quote { buyer: addr(3), response: b(7), seller: b(2), pay_to: addr(3), token: addr(4), amount: 5, request: b(5), expires: 1020, id: b(6) };
    let got = q.to_xdr(&e);
    let want = "0000001100000001000000090000000f00000006616d6f756e7400000000000a000000000000000000000000000000050000000f000000056275796572000000000000120000000103030303030303030303030303030303030303030303030303030303030303030000000f00000007657870697265730000000003000003fc0000000f00000002696400000000000d0000002006060606060606060606060606060606060606060606060606060606060606060000000f000000067061795f746f0000000000120000000103030303030303030303030303030303030303030303030303030303030303030000000f0000000772657175657374000000000d0000002005050505050505050505050505050505050505050505050505050505050505050000000f00000008726573706f6e73650000000d0000002007070707070707070707070707070707070707070707070707070707070707070000000f0000000673656c6c657200000000000d0000002002020202020202020202020202020202020202020202020202020202020202020000000f00000005746f6b656e00000000000012000000010404040404040404040404040404040404040404040404040404040404040404";
    assert_eq!(got.len() as usize, want.len() / 2);
    for (i, x) in got.iter().enumerate() { assert_eq!(x, u8::from_str_radix(&want[i * 2..i * 2 + 2], 16).unwrap()); }
}

mod fuzz;
mod wasm;

fn approve(t: &T, req: u8, amount: i128) {
    QuoteLockClient::new(&t.e, &t.id).approve_payment(&pk(&t.e, &t.seller), &BytesN::from_array(&t.e, &[req; 32]), &amount);
}
fn reviewed(above: i128) -> T { let t = setup(); QuoteLockClient::new(&t.e, &t.id).set_review(&above); t }
#[test] fn large_payment_needs_the_owner() {
    let t = reviewed(5);
    assert_eq!(pay(&t, 1, 1, 5, 5), Ok(()));   // the limit itself needs no approval
    assert_eq!(pay(&t, 2, 2, 6, 6), Err(Error::NeedsApproval));
    approve(&t, 2, 6);
    assert_eq!(pay(&t, 2, 2, 6, 6), Ok(()));
}
#[test] fn approval_is_for_one_request_and_amount() {
    let t = reviewed(5); approve(&t, 1, 6);
    assert_eq!(pay(&t, 1, 1, 7, 7), Err(Error::NeedsApproval));
    assert_eq!(pay(&t, 2, 2, 6, 6), Err(Error::NeedsApproval));
}
#[test] fn approval_is_used_once() {
    let t = reviewed(5); approve(&t, 1, 6);
    assert_eq!(pay(&t, 1, 1, 6, 6), Ok(()));
    t.e.ledger().set_sequence_number(1000 + RETRY_WINDOW);
    assert_eq!(pay(&t, 2, 1, 6, 6), Err(Error::NeedsApproval));
}
#[test] fn approval_expires() {
    let t = reviewed(5); approve(&t, 1, 6);
    t.e.ledger().set_sequence_number(1001 + APPROVAL_LIFE);
    assert_eq!(pay(&t, 1, 1, 6, 6), Err(Error::NeedsApproval));
}
#[test] fn approval_does_not_bypass_budgets() {
    let t = reviewed(5); pay(&t, 1, 1, 5, 5).unwrap(); approve(&t, 2, 10); approve(&t, 3, 10);
    pay(&t, 2, 2, 10, 10).unwrap();
    assert_eq!(pay(&t, 3, 3, 10, 10), Ok(()));
    approve(&t, 4, 6);
    assert_eq!(pay(&t, 4, 4, 6, 6), Err(Error::OverDaily));
}
