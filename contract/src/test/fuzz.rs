//! Differential test: thousands of random payments and owner actions, each compared with a small reference
//! model of the rules written separately from the contract. Deterministic: a failure prints its seed and step.
extern crate std;
use super::*;
use std::{collections::HashMap, vec::Vec as List};

struct Rng(u64);
impl Rng {
    fn next(&mut self) -> u64 { self.0 ^= self.0 << 13; self.0 ^= self.0 >> 7; self.0 ^= self.0 << 17; self.0 }
    fn below(&mut self, n: u64) -> u64 { self.next() % n }
    /// True once in `n`.
    fn one_in(&mut self, n: u64) -> bool { self.below(n) == 0 }
}

/// What the contract should remember, kept in plain Rust collections.
#[derive(Default)]
struct Model {
    revoked: bool,
    daily: i128,
    sellers: HashMap<u8, (i128, i128)>,       // seller -> (price cap, daily budget)
    used: HashMap<u8, u32>,                   // quote id -> ledger it was paid
    requests: HashMap<(u8, u8), u32>,         // (seller, request) -> ledger it was paid
    spent: HashMap<u64, i128>,                // day -> total
    seller_spent: HashMap<(u8, u64), i128>,   // (seller, day) -> total
}

struct Ask { seller: u8, id: u8, req: u8, quoted: i128, sent: i128, life: i64, fault: u64 }

impl Model {
    /// The rules in the order `__check_auth` documents them. Ok records the payment.
    fn pay(&mut self, a: &Ask, now: u32, day: u64) -> Result<(), Error> {
        if self.revoked { return Err(Error::Revoked); }
        let &(cap, seller_daily) = self.sellers.get(&a.seller).ok_or(Error::UnknownSeller)?;
        if (1..=4).contains(&a.fault) { return Err(Error::BadContext); }
        if (5..=7).contains(&a.fault) || a.sent != a.quoted { return Err(Error::Mismatch); }
        if a.sent <= 0 || a.sent > cap { return Err(Error::OverPrice); }
        if a.life < 0 || a.life > MAX_QUOTE_LIFE as i64 { return Err(Error::Expired); }
        if self.used.get(&a.id).is_some_and(|&at| now <= at + MAX_QUOTE_LIFE) { return Err(Error::QuoteUsed); }
        if self.requests.get(&(a.seller, a.req)).is_some_and(|&at| now < at + RETRY_WINDOW) { return Err(Error::DuplicateRequest); }
        let by_seller = self.seller_spent.get(&(a.seller, day)).copied().unwrap_or(0) + a.sent;
        if by_seller > seller_daily { return Err(Error::SellerBudget); }
        let total = self.spent.get(&day).copied().unwrap_or(0) + a.sent;
        if total > self.daily { return Err(Error::OverDaily); }
        self.used.insert(a.id, now);
        self.requests.insert((a.seller, a.req), now);
        self.spent.insert(day, total);
        self.seller_spent.insert((a.seller, day), by_seller);
        Ok(())
    }
}

#[test]
fn contract_agrees_with_the_reference_model() {
    let mut seen: HashMap<u32, u32> = HashMap::new();
    for seed in 1..=60u64 {
        let mut r = Rng(seed.wrapping_mul(0x9E37_79B9_7F4A_7C15) | 1);
        let t = setup();
        // Keep stored entries alive for the whole run, as they are within a day on a real network.
        t.e.ledger().with_mut(|l| { l.min_persistent_entry_ttl = 1_000_000; l.max_entry_ttl = 2_000_000; });
        let owner = QuoteLockClient::new(&t.e, &t.id);
        let keys: List<SigningKey> = (0..3).map(|i| SigningKey::from_bytes(&[20 + i; 32])).collect();
        let mut m = Model { daily: 25, ..Model::default() };
        owner.remove_seller(&pk(&t.e, &t.seller));
        for s in 0..2u8 { owner.set_seller(&pk(&t.e, &keys[s as usize]), &t.to, &10, &18); m.sellers.insert(s, (10, 18)); }
        let (mut now, mut day) = (1000u32, 0u64);

        for step in 0..150 {
            match r.below(20) {
                0 => { now += r.below(70) as u32; t.e.ledger().set_sequence_number(now); }
                1 => if r.one_in(4) { day += 1; t.e.ledger().set_timestamp(day * 86_400); }
                2 => if m.revoked { owner.set_agent(&pk(&t.e, &t.agent)); m.revoked = false; }
                     else if r.one_in(3) { owner.revoke(); m.revoked = true; }
                3 => { let s = r.below(3) as u8;
                       if r.one_in(3) { owner.remove_seller(&pk(&t.e, &keys[s as usize])); m.sellers.remove(&s); }
                       else { let (cap, daily) = (r.below(12) as i128 + 1, r.below(30) as i128);
                              owner.set_seller(&pk(&t.e, &keys[s as usize]), &t.to, &cap, &daily); m.sellers.insert(s, (cap, daily)); } }
                4 => { let daily = r.below(40) as i128; owner.set_daily(&daily); m.daily = daily; }
                _ => {
                    let quoted = if r.one_in(10) { r.below(16) as i128 - 3 } else { r.below(8) as i128 + 1 };
                    let a = Ask { seller: r.below(3) as u8, id: r.below(40) as u8, req: r.below(12) as u8, quoted,
                        sent: if r.one_in(10) { quoted + 1 } else { quoted },
                        life: if r.one_in(10) { r.below(140) as i64 - 20 } else { 20 },
                        fault: if r.one_in(5) { r.below(7) + 1 } else { 0 } };
                    let mut c = case(&t, a.id, a.req, a.quoted);
                    c.seller = keys[a.seller as usize].clone();
                    c.quote.seller = pk(&t.e, &c.seller);
                    c.quote.expires = (now as i64 + a.life) as u32;
                    c.sent = a.sent;
                    match a.fault {
                        1 => c.token = Address::generate(&t.e),
                        2 => c.fn_name = "approve",
                        3 => c.copies = 2,
                        4 => c.copies = 0,
                        5 => c.to = Address::generate(&t.e),
                        6 => c.quote.buyer = Address::generate(&t.e),
                        7 => { let x = Address::generate(&t.e); c.to = x.clone(); c.quote.pay_to = x; }
                        _ => {}
                    }
                    let want = m.pay(&a, now, day);
                    let got = check(&t, c).map_err(|x| x.expect("contract error"));
                    assert_eq!(got, want, "seed {seed} step {step}");
                    *seen.entry(want.err().map_or(0, |e| e as u32)).or_default() += 1;
                }
            }
        }
    }
    // Every outcome (paid and all ten rules) must actually have been exercised.
    for code in 0..=10 { assert!(seen.get(&code).copied().unwrap_or(0) > 10, "outcome {code} barely reached: {seen:?}"); }
    std::println!("outcomes: {seen:?}");
}
