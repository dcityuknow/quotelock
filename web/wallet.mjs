// Owner panel for the hosted page: a Freighter wallet owns the QuoteLock account and signs every owner transaction.
// The agent keeps its own key and pays without the wallet; that separation is the point of the account.
import { isConnected, requestAccess, getNetworkDetails, signTransaction } from '@stellar/freighter-api';
import * as S from '@stellar/stellar-sdk';
import { st, save, reset, kp, useOwner, PRICE } from '../src/context.mjs';
import { call } from '../src/chain.mjs';
import { addr, i128 } from '../src/lib.mjs';

const ok = r => { if (r?.error) throw new Error(r.error.message || String(r.error)); return r; };

useOwner(async xdr => {
  const r = ok(await signTransaction(xdr, { networkPassphrase: S.Networks.TESTNET, address: st.wallet }));
  if (r.signerAddress && r.signerAddress !== st.wallet) throw new Error('Freighter is on another account than the owner');
  return r.signedTxXdr;
});

const missing = Object.assign(new Error('Freighter was not found.'), { missing: true });

/** A small dialog for connection problems; without a wallet extension it offers the download. */
function explain(e) {
  const vi = document.documentElement.lang === 'vi';
  const text = !e.missing ? e.message : vi
    ? 'Chưa tìm thấy ví Freighter trong trình duyệt này. Cài tiện ích, tạo ví, chuyển sang Test Net, rồi tải lại trang.'
    : 'No Freighter wallet was found in this browser. Install the extension, create a wallet, switch it to Test Net, then reload this page.';
  const box = el('dialog', { style: 'max-width:360px;padding:24px;border-radius:16px;border:1px solid #7c6cf0;background:#0f1430;color:#e8eaf6;font:14px/1.5 system-ui' },
    el('p', { textContent: text, style: 'margin:0 0 16px' }));
  const row = el('div', { style: 'display:flex;gap:8px;justify-content:flex-end;align-items:center' },
    el('button', { type: 'button', style, textContent: vi ? 'Đóng' : 'Close', onclick: () => box.close() }));
  if (e.missing) row.append(el('a', { href: 'https://www.freighter.app/', target: '_blank', rel: 'noopener', textContent: vi ? 'Tải Freighter ↗' : 'Get Freighter ↗',
    style: `${style};background:#6d5cf0;border-color:#6d5cf0;color:#fff;text-decoration:none` }));
  box.append(row);
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
}

async function connect() {
  if (!(await isConnected()).isConnected) throw missing;
  const { address } = ok(await requestAccess());
  if (ok(await getNetworkDetails()).networkPassphrase !== S.Networks.TESTNET) throw new Error('Switch Freighter to Test Net first.');
  if (st.ready && !confirm('This starts over with a new account owned by your wallet. Continue?')) return;
  reset();
  st.wallet = address;
  save();
  location.reload();
}

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const style = 'font:13px system-ui;padding:6px 12px;border-radius:8px;border:1px solid #7c6cf0;background:transparent;color:inherit;cursor:pointer';
const status = el('span', { role: 'status' });
let working = false;

/** Run one owner action at a time and say what happened. */
async function act(text, job) {
  if (working) return;
  working = true;
  status.textContent = `${text}: confirm in your wallet if asked…`;
  try {
    const hash = await job();
    status.replaceChildren(`${text}: done. `, hash ? el('a', { href: `https://stellar.expert/explorer/testnet/tx/${hash}`, target: '_blank', rel: 'noopener', textContent: 'transaction', style: 'color:inherit' }) : '');
  } catch (e) { status.textContent = `${text} failed: ${e.message.split('\n')[0].slice(0, 160)}`; }
  working = false;
}
const owner = (fn, ...args) => call(kp('owner'), st.contract, fn, ...args).then(r => r.hash);

export function mountOwnerPanel() {
  const who = el('b');
  const daily = el('input', { type: 'number', min: '0', step: '1', value: '20', ariaLabel: 'Daily budget in XLM', style: `${style};width:80px;cursor:text` });
  const controls = el('span', { style: 'display:inline-flex;gap:8px;flex-wrap:wrap;align-items:center' }, 'Daily budget (XLM)', daily,
    el('button', { style, type: 'button', textContent: 'Set budget', onclick: () => act('Set budget', () => {
      const xlm = Number(daily.value);
      if (!(xlm >= 0 && xlm <= 1e6)) throw new Error('enter a number of XLM');
      return owner('set_daily', i128(BigInt(Math.round(xlm * 1e7))));
    }) }),
    el('button', { style, type: 'button', textContent: 'Withdraw 10 XLM', onclick: () => act('Withdraw', () =>
      owner('withdraw', addr(kp('owner').publicKey()), i128(PRICE * 10n))) }));
  // The button itself is in the app header.
  globalThis.quotelockWallet = { address: () => st.wallet, connect: () => connect().catch(explain) };
  const show = () => {
    who.textContent = st.wallet ? `Owner: your wallet ${st.wallet.slice(0, 4)}…${st.wallet.slice(-4)}` : 'Owner: a throwaway key in this browser';
    controls.style.display = st.ready ? 'inline-flex' : 'none';
  };
  const panel = el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center;align-items:center;padding:16px;border:1px solid rgba(128,128,128,.3);border-radius:16px;font:13px system-ui' }, who, controls, status);
  show();
  setInterval(() => {   // the app renders its slot after this script runs
    const slot = document.getElementById('owner-panel');
    if (slot && panel.parentNode !== slot) slot.append(panel);
    show();
  }, 300);
}
