// How log entries from /api/state are read by the interface.
export const PRICE_XLM = 1;
/** The order __check_auth tests things in (contract/src/lib.rs), by rule number. */
export const CHECKS = [1, 2, 9, 3, 7, 4, 5, 6, 10, 8];
export const RULES = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

/** A rule number from the contract means "refused"; any other failure is an error. */
export const outcome = x => x.ok ? 'ok' : (x.code >= 1 && x.code <= 10) || x.refused ? 'blocked' : 'error';
export const isOwnerAction = x => ['deploy', 'revoke', 'restore'].includes(x.kind);
export const isPayment = x => !isOwnerAction(x) && !x.resisted && !['setup', 'reset'].includes(x.kind);
export const kindName = (t, kind) => t({ deploy: 'setupTitle', pay: 'buyTitle' }[kind] || kind);
export const reasonText = (t, x) => x.note === 'payFirst' ? t('payFirst')
  : outcome(x) === 'blocked' ? (x.code ? t('r' + x.code) : t('noRule')) : x.note;

/** Successful purchases since 00:00 UTC, the same day boundary the contract uses. */
export function spentToday(log, price = PRICE_XLM) {
  const today = new Date().toISOString().slice(0, 10);
  return log.filter(x => x.ok && x.hash && x.at?.startsWith(today) && isPayment(x)).length * Math.round(price * 1e7) / 1e7;
}
export const short = (s, n = 6) => `${s.slice(0, n)}…${s.slice(-n)}`;
export const explorer = (type, id) => `https://stellar.expert/explorer/testnet/${type}/${id}`;
