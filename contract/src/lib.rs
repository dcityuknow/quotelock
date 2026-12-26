#![no_std]
//! QuoteLock: a smart account that only pays what a registered seller quoted.
use soroban_sdk::{auth::{Context, CustomAccountInterface}, contract, contracterror, contractimpl,
    contracttype, crypto::Hash, token, xdr::ToXdr, Address, Bytes, BytesN, Env, Symbol, TryFromVal, Vec};

/// Ledgers (~5 min) during which the same request cannot be paid twice.
pub const RETRY_WINDOW: u32 = 60;
/// Longest accepted quote lifetime, in ledgers.
pub const MAX_QUOTE_LIFE: u32 = 100;

#[contracttype] #[derive(Clone)]
pub struct Quote { pub buyer: Address, pub seller: BytesN<32>, pub pay_to: Address, pub token: Address, pub amount: i128,
    pub request: BytesN<32>,
    /// Hash of the data the seller promises to deliver. Signed evidence; not checkable on-chain.
    pub response: BytesN<32>, pub expires: u32, pub id: BytesN<32> }
#[contracttype] #[derive(Clone)]
pub struct Sig { pub quote: Quote, pub agent_sig: BytesN<64>, pub seller_sig: BytesN<64> }
#[contracttype] #[derive(Clone)]
pub struct Seller { pub pay_to: Address, pub max: i128 }
#[contracttype]
pub enum Key { Owner, Agent, Token, Daily, Seller(BytesN<32>), Used(BytesN<32>), Req(BytesN<32>), Day(u64) }

#[contracterror] #[derive(Copy, Clone, Debug, PartialEq)] #[repr(u32)]
pub enum Error { Revoked = 1, UnknownSeller = 2, Mismatch = 3, Expired = 4, QuoteUsed = 5,
    DuplicateRequest = 6, OverPrice = 7, OverDaily = 8, BadContext = 9 }

#[contract]
pub struct QuoteLock;

fn owner(e: &Env) -> Address { e.storage().instance().get(&Key::Owner).unwrap() }

#[contractimpl]
impl QuoteLock {
    pub fn __constructor(e: Env, owner: Address, agent: BytesN<32>, token: Address, daily: i128) {
        let s = e.storage().instance();
        s.set(&Key::Owner, &owner); s.set(&Key::Agent, &agent);
        s.set(&Key::Token, &token); s.set(&Key::Daily, &daily);
    }
    pub fn set_seller(e: Env, key: BytesN<32>, pay_to: Address, max: i128) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Seller(key), &Seller { pay_to, max });
    }
    pub fn set_agent(e: Env, agent: BytesN<32>) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Agent, &agent);
    }
    pub fn revoke(e: Env) {
        owner(&e).require_auth();
        e.storage().instance().remove(&Key::Agent);
    }
    pub fn withdraw(e: Env, to: Address, amount: i128) {
        owner(&e).require_auth();
        let t: Address = e.storage().instance().get(&Key::Token).unwrap();
        token::Client::new(&e, &t).transfer(&e.current_contract_address(), &to, &amount);
    }
}

#[contractimpl]
impl CustomAccountInterface for QuoteLock {
    type Signature = Sig;
    type Error = Error;
    // No events here: x402 facilitators expect only the token transfer event.
    fn __check_auth(e: Env, payload: Hash<32>, sig: Sig, ctx: Vec<Context>) -> Result<(), Error> {
        let st = e.storage().instance();
        let q = sig.quote;
        let agent: BytesN<32> = st.get(&Key::Agent).ok_or(Error::Revoked)?;
        let seller: Seller = st.get(&Key::Seller(q.seller.clone())).ok_or(Error::UnknownSeller)?;
        let qh: BytesN<32> = e.crypto().sha256(&q.clone().to_xdr(&e)).into();
        let mut msg = Bytes::from_array(&e, &payload.to_array());
        msg.append(&Bytes::from(qh.clone()));
        let digest: BytesN<32> = e.crypto().sha256(&msg).to_bytes();
        e.crypto().ed25519_verify(&agent, &Bytes::from(digest), &sig.agent_sig);
        e.crypto().ed25519_verify(&q.seller, &Bytes::from(qh), &sig.seller_sig);

        // The signed action must be exactly the quoted transfer, and nothing else.
        if ctx.len() != 1 { return Err(Error::BadContext); }
        let Context::Contract(c) = ctx.get(0).unwrap() else { return Err(Error::BadContext) };
        let token: Address = st.get(&Key::Token).unwrap();
        if c.contract != token || c.fn_name != Symbol::new(&e, "transfer") || c.args.len() != 3 {
            return Err(Error::BadContext);
        }
        let to = Address::try_from_val(&e, &c.args.get(1).unwrap()).map_err(|_| Error::BadContext)?;
        let amount = i128::try_from_val(&e, &c.args.get(2).unwrap()).map_err(|_| Error::BadContext)?;
        if q.buyer != e.current_contract_address() || to != q.pay_to || to != seller.pay_to || amount != q.amount || q.token != token {
            return Err(Error::Mismatch);
        }
        if amount <= 0 || amount > seller.max { return Err(Error::OverPrice); }

        let now = e.ledger().sequence();
        if q.expires < now || q.expires - now > MAX_QUOTE_LIFE { return Err(Error::Expired); }
        let tmp = e.storage().temporary();
        let used = Key::Used(q.id);
        if tmp.has(&used) { return Err(Error::QuoteUsed); }
        let req = Key::Req(q.request);
        if tmp.get::<_, u32>(&req).is_some_and(|at| now < at + RETRY_WINDOW) {
            return Err(Error::DuplicateRequest);
        }
        let day = Key::Day(e.ledger().timestamp() / 86_400);
        let spent = tmp.get::<_, i128>(&day).unwrap_or(0) + amount;
        if spent > st.get::<_, i128>(&Key::Daily).unwrap() { return Err(Error::OverDaily); }

        tmp.set(&used, &true); tmp.extend_ttl(&used, MAX_QUOTE_LIFE, MAX_QUOTE_LIFE);
        tmp.set(&req, &now); tmp.extend_ttl(&req, RETRY_WINDOW, RETRY_WINDOW);
        tmp.set(&day, &spent); tmp.extend_ttl(&day, 34_560, 34_560);
        Ok(())
    }
}
#[cfg(test)]
mod test;
