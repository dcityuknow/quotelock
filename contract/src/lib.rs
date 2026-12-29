#![no_std]
//! QuoteLock: a smart account that only pays what a registered seller quoted.
use soroban_sdk::{auth::{Context, CustomAccountInterface}, contract, contracterror, contractevent, contractimpl,
    contracttype, crypto::Hash, token, xdr::ToXdr, Address, Bytes, BytesN, Env, Symbol, TryFromVal, Vec};

/// Ledgers (~5 min) during which the same request cannot be paid twice.
pub const RETRY_WINDOW: u32 = 60;
/// Longest accepted quote lifetime, in ledgers.
pub const MAX_QUOTE_LIFE: u32 = 100;
/// Ledgers (~1 hour) an owner approval of a large payment stays usable.
pub const APPROVAL_LIFE: u32 = 720;
/// Prefix of every seller-signed quote, so the signature cannot be mistaken for any other signed hash.
pub const DOMAIN: &[u8] = b"QuoteLock/quote/v2";

#[contracttype] #[derive(Clone)]
pub struct Quote { pub buyer: Address, pub seller: BytesN<32>, pub pay_to: Address, pub token: Address, pub amount: i128,
    pub request: BytesN<32>,
    /// Hash of the data the seller promises to deliver. Signed evidence; not checkable on-chain.
    pub response: BytesN<32>, pub expires: u32, pub id: BytesN<32> }
#[contracttype] #[derive(Clone)]
pub struct Sig { pub quote: Quote, pub agent_sig: BytesN<64>, pub seller_sig: BytesN<64> }
#[contracttype] #[derive(Clone)]
pub struct Seller { pub pay_to: Address, pub max: i128, pub daily: i128 }
#[contracttype]
pub enum Key { Owner, Agent, Token, Daily, Seller(BytesN<32>), Used(BytesN<32>), Req(BytesN<32>, BytesN<32>), Day(u64), SellerDay(BytesN<32>, u64), Review, Approval(BytesN<32>, BytesN<32>) }

#[contracterror] #[derive(Copy, Clone, Debug, PartialEq)] #[repr(u32)]
pub enum Error { Revoked = 1, UnknownSeller = 2, Mismatch = 3, Expired = 4, QuoteUsed = 5,
    DuplicateRequest = 6, OverPrice = 7, OverDaily = 8, BadContext = 9, SellerBudget = 10, NeedsApproval = 11 }

// Events come from owner calls only. `__check_auth` must emit none: the x402 facilitator refuses a
// payment with any event besides the token transfer, and a refused call keeps no events at all.
#[contractevent]
pub struct AgentRevoked {}
#[contractevent]
pub struct SellerUpdated { #[topic] pub seller: BytesN<32>, pub active: bool }

#[contractevent]
pub struct ReviewChanged { pub above: i128 }
#[contractevent]
pub struct PaymentApproved { #[topic] pub seller: BytesN<32>, pub request: BytesN<32>, pub amount: i128 }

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
    /// Register or update a seller: where it is paid, its price cap and its own daily budget.
    pub fn set_seller(e: Env, key: BytesN<32>, pay_to: Address, max: i128, daily: i128) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Seller(key.clone()), &Seller { pay_to, max, daily });
        SellerUpdated { seller: key, active: true }.publish(&e);
    }
    pub fn remove_seller(e: Env, key: BytesN<32>) {
        owner(&e).require_auth();
        e.storage().instance().remove(&Key::Seller(key.clone()));
        SellerUpdated { seller: key, active: false }.publish(&e);
    }
    /// Daily budget across all sellers.
    pub fn set_daily(e: Env, daily: i128) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Daily, &daily);
    }
    /// Payments above `above` need the owner's approval. Off until the owner sets it.
    pub fn set_review(e: Env, above: i128) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Review, &above);
        ReviewChanged { above }.publish(&e);
    }
    /// Approve one payment: this seller, this request, exactly this amount. Used once.
    pub fn approve_payment(e: Env, seller: BytesN<32>, request: BytesN<32>, amount: i128) {
        owner(&e).require_auth();
        let key = Key::Approval(seller.clone(), request.clone());
        let until = e.ledger().sequence() + APPROVAL_LIFE;
        e.storage().temporary().set(&key, &(amount, until));
        e.storage().temporary().extend_ttl(&key, APPROVAL_LIFE, APPROVAL_LIFE);
        PaymentApproved { seller, request, amount }.publish(&e);
    }
    pub fn set_agent(e: Env, agent: BytesN<32>) {
        owner(&e).require_auth();
        e.storage().instance().set(&Key::Agent, &agent);
    }
    pub fn revoke(e: Env) {
        owner(&e).require_auth();
        e.storage().instance().remove(&Key::Agent);
        AgentRevoked {}.publish(&e);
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
    fn __check_auth(e: Env, payload: Hash<32>, sig: Sig, ctx: Vec<Context>) -> Result<(), Error> {
        let st = e.storage().instance();
        let q = sig.quote;
        let agent: BytesN<32> = st.get(&Key::Agent).ok_or(Error::Revoked)?;
        let seller: Seller = st.get(&Key::Seller(q.seller.clone())).ok_or(Error::UnknownSeller)?;
        let mut signed = Bytes::from_slice(&e, DOMAIN);
        signed.append(&q.clone().to_xdr(&e));
        let qh: BytesN<32> = e.crypto().sha256(&signed).into();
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
        // Per seller: two sellers may both serve the same path.
        let req = Key::Req(q.seller.clone(), q.request.clone());
        let approval = Key::Approval(q.seller.clone(), q.request);
        if tmp.get::<_, u32>(&req).is_some_and(|at| now < at + RETRY_WINDOW) {
            return Err(Error::DuplicateRequest);
        }
        let today = e.ledger().timestamp() / 86_400;
        // One seller cannot use up the whole budget by issuing many quotes.
        let seller_day = Key::SellerDay(q.seller.clone(), today);
        let seller_spent = tmp.get::<_, i128>(&seller_day).unwrap_or(0) + amount;
        if seller_spent > seller.daily { return Err(Error::SellerBudget); }
        let day = Key::Day(today);
        let spent = tmp.get::<_, i128>(&day).unwrap_or(0) + amount;
        if spent > st.get::<_, i128>(&Key::Daily).unwrap() { return Err(Error::OverDaily); }

        // Checked last: the owner is only asked about a payment that passes every other rule.
        if st.get::<_, i128>(&Key::Review).is_some_and(|above| amount > above) {
            let ok = tmp.get::<_, (i128, u32)>(&approval).is_some_and(|(a, until)| a == amount && now <= until);
            if !ok { return Err(Error::NeedsApproval); }
            tmp.remove(&approval);
        }

        tmp.set(&used, &true); tmp.extend_ttl(&used, MAX_QUOTE_LIFE, MAX_QUOTE_LIFE);
        tmp.set(&req, &now); tmp.extend_ttl(&req, RETRY_WINDOW, RETRY_WINDOW);
        tmp.set(&day, &spent); tmp.extend_ttl(&day, 34_560, 34_560);
        tmp.set(&seller_day, &seller_spent); tmp.extend_ttl(&seller_day, 34_560, 34_560);
        Ok(())
    }
}
#[cfg(test)]
mod test;
