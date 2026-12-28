extern crate std;
use super::*;
use ed25519_dalek::{Signer, SigningKey};
use soroban_sdk::{auth::ContractContext, testutils::Address as _, vec, IntoVal};

fn run(to_allowed: bool, amount: i128, times: u32) -> std::vec::Vec<Result<(), Result<Error, soroban_sdk::InvokeError>>> {
    let e = Env::default();
    let agent = SigningKey::from_bytes(&[1; 32]);
    let (token, allowed, other) = (Address::generate(&e), Address::generate(&e), Address::generate(&e));
    let id = e.register(CapWallet, (BytesN::from_array(&e, &agent.verifying_key().to_bytes()), token.clone(), allowed.clone(), 20i128, 30i128));
    let payload = BytesN::from_array(&e, &[7; 32]);
    let sig = BytesN::from_array(&e, &agent.sign(&[7; 32]).to_bytes());
    let to = if to_allowed { allowed } else { other };
    let ctx = vec![&e, Context::Contract(ContractContext { contract: token, fn_name: Symbol::new(&e, "transfer"),
        args: (id.clone(), to, amount).into_val(&e) })];
    (0..times).map(|_| e.try_invoke_contract_check_auth::<Error>(&id, &payload, sig.clone().into_val(&e), &ctx)).collect()
}
#[test] fn stops_what_a_cap_and_allowlist_can_stop() {
    assert_eq!(run(false, 10, 1), [Err(Ok(Error::NotAllowed))]);
    assert_eq!(run(true, 21, 1), [Err(Ok(Error::OverCap))]);
    assert_eq!(run(true, 20, 2)[1], Err(Ok(Error::OverDaily)));
}
/// The gap QuoteLock closes: nothing ties a payment to what a seller asked for.
#[test] fn pays_any_amount_under_the_cap_again_and_again() {
    assert_eq!(run(true, 15, 1), [Ok(())]);
    assert_eq!(run(true, 10, 3), [Ok(()), Ok(()), Ok(())]);
}
