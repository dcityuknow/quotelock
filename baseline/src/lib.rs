#![no_std]
//! CapWallet: the control for the side-by-side testnet run. NOT part of QuoteLock.
//! It is the usual agent wallet policy: agent key, recipient allowlist, per-payment cap, daily budget.
//! It is deliberately small and written by the same team; it stands for the mechanism, not for any other product.
use soroban_sdk::{auth::{Context, CustomAccountInterface}, contract, contracterror, contractimpl, contracttype,
    crypto::Hash, Address, BytesN, Env, Symbol, TryFromVal, Vec};

#[contracttype]
pub enum Key { Agent, Token, Allowed, Cap, Daily, Day(u64) }

#[contracterror] #[derive(Copy, Clone, Debug, PartialEq)] #[repr(u32)]
pub enum Error { OverCap = 1, NotAllowed = 2, OverDaily = 3, BadContext = 4 }

#[contract]
pub struct CapWallet;

#[contractimpl]
impl CapWallet {
    pub fn __constructor(e: Env, agent: BytesN<32>, token: Address, allowed: Address, cap: i128, daily: i128) {
        let s = e.storage().instance();
        s.set(&Key::Agent, &agent); s.set(&Key::Token, &token); s.set(&Key::Allowed, &allowed);
        s.set(&Key::Cap, &cap); s.set(&Key::Daily, &daily);
    }
}

#[contractimpl]
impl CustomAccountInterface for CapWallet {
    type Signature = BytesN<64>;
    type Error = Error;
    fn __check_auth(e: Env, payload: Hash<32>, sig: BytesN<64>, ctx: Vec<Context>) -> Result<(), Error> {
        let st = e.storage().instance();
        let agent: BytesN<32> = st.get(&Key::Agent).unwrap();
        e.crypto().ed25519_verify(&agent, &payload.into(), &sig);
        if ctx.len() != 1 { return Err(Error::BadContext); }
        let Context::Contract(c) = ctx.get(0).unwrap() else { return Err(Error::BadContext) };
        if c.contract != st.get::<_, Address>(&Key::Token).unwrap() || c.fn_name != Symbol::new(&e, "transfer") || c.args.len() != 3 {
            return Err(Error::BadContext);
        }
        let to = Address::try_from_val(&e, &c.args.get(1).unwrap()).map_err(|_| Error::BadContext)?;
        let amount = i128::try_from_val(&e, &c.args.get(2).unwrap()).map_err(|_| Error::BadContext)?;
        if to != st.get::<_, Address>(&Key::Allowed).unwrap() { return Err(Error::NotAllowed); }
        if amount <= 0 || amount > st.get::<_, i128>(&Key::Cap).unwrap() { return Err(Error::OverCap); }
        let tmp = e.storage().temporary();
        let day = Key::Day(e.ledger().timestamp() / 86_400);
        let spent = tmp.get::<_, i128>(&day).unwrap_or(0) + amount;
        if spent > st.get::<_, i128>(&Key::Daily).unwrap() { return Err(Error::OverDaily); }
        tmp.set(&day, &spent); tmp.extend_ttl(&day, 34_560, 34_560);
        Ok(())
    }
}
#[cfg(test)]
mod test;
