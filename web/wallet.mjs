// The wallet of the hosted page. The wallet OWNS the QuoteLock account: it sets the budget, revokes the agent and
// withdraws. The agent keeps its own key and pays without the wallet; that separation is the point of the account.
// Two choices: a temporary key made in this browser (nothing to install), or a Freighter wallet.
import { isConnected, requestAccess, getNetworkDetails, signTransaction } from '@stellar/freighter-api';
import * as S from '@stellar/stellar-sdk';
import { st, save, reset, kp, useOwner, token } from '../src/context.mjs';
import { call, ensureKeys } from '../src/chain.mjs';
import { addr, i128 } from '../src/lib.mjs';

const ok = r => { if (r?.error) throw new Error(r.error.message || String(r.error)); return r; };

useOwner(async xdr => {
  const r = ok(await signTransaction(xdr, { networkPassphrase: S.Networks.TESTNET, address: st.wallet }));
  if (r.signerAddress && r.signerAddress !== st.wallet) throw new Error('Freighter is on another account than the owner');
  return r.signedTxXdr;
});

const vi = () => document.documentElement.lang === 'vi';
const say = (vietnamese, english) => vi() ? vietnamese : english;
const address = () => st.wallet || (st.keys ? kp('owner').publicKey() : '');
const short = a => `${a.slice(0, 4)}…${a.slice(-4)}`;

const el = (tag, props = {}, ...children) => {
  const node = Object.assign(document.createElement(tag), props);
  node.append(...children);
  return node;
};
const style = 'font:13px system-ui;padding:8px 14px;border-radius:8px;border:1px solid #7c6cf0;background:transparent;color:inherit;cursor:pointer';
const solid = `${style};background:#6d5cf0;border-color:#6d5cf0;color:#fff;text-decoration:none`;
const button = (textContent, onclick, css = style) => el('button', { type: 'button', textContent, onclick, style: css });

/** A small dialog. Returns it, already open. */
function dialog(...children) {
  const box = el('dialog', { style: 'width:min(360px,90vw);padding:24px;border-radius:16px;border:1px solid #7c6cf0;background:#0f1430;color:#e8eaf6;font:14px/1.5 system-ui' },
    el('div', { style: 'display:flex;flex-direction:column;gap:12px' }, ...children));
  box.firstChild.append(button(say('Đóng', 'Close'), () => box.close()));
  box.addEventListener('close', () => box.remove());
  document.body.append(box);
  box.showModal();
  return box;
}
const text = (textContent, css = '') => el('p', { textContent, style: `margin:0;${css}` });
const small = 'font-size:12px;opacity:.7';

const missing = Object.assign(new Error('Freighter was not found.'), { missing: true });
/** Connection problems; without a wallet extension this offers the download. */
function explain(e) {
  if (!e.missing) return dialog(text(e.message));
  dialog(text(say('Chưa tìm thấy ví Freighter trong trình duyệt này. Cài tiện ích, chuyển sang Test Net rồi tải lại trang. Hoặc dùng ví tạm, không cần cài gì.',
    'No Freighter wallet in this browser. Install the extension, switch it to Test Net and reload. Or use a temporary wallet, nothing to install.')),
  el('a', { href: 'https://www.freighter.app/', target: '_blank', rel: 'noopener', textContent: say('Tải Freighter ↗', 'Get Freighter ↗'), style: `${solid};text-align:center` }),
  button(say('Dùng ví tạm', 'Use a temporary wallet'), () => { closeAll(); useTemporary(); }));
}
const closeAll = () => document.querySelectorAll('dialog').forEach(d => d.close());

/** Replacing the owner starts a new account, and the old temporary key is forgotten. */
const mayStartOver = () => !st.ready || confirm(say('Việc này tạo tài khoản mới. Khóa ví tạm cũ sẽ mất, hãy tải về trước nếu cần. Tiếp tục?',
  'This starts a new account. The old temporary key will be forgotten: download it first if you need it. Continue?'));

async function connectFreighter() {
  if (!(await isConnected()).isConnected) throw missing;
  const { address: found } = ok(await requestAccess());
  if (ok(await getNetworkDetails()).networkPassphrase !== S.Networks.TESTNET) throw new Error(say('Hãy chuyển Freighter sang Test Net.', 'Switch Freighter to Test Net first.'));
  if (!mayStartOver()) return;
  reset();
  st.wallet = found;
  save();
  location.reload();
}

function useTemporary() {
  if (st.wallet) { if (!mayStartOver()) return; reset(); }
  ensureKeys();
  location.reload();   // the header then shows the address
}

function downloadKey() {
  const owner = kp('owner');
  const file = `QuoteLock temporary wallet (Stellar TESTNET only, never send real money here)\nAddress: ${owner.publicKey()}\nSecret key: ${owner.secret()}\n${st.contract ? `QuoteLock account: ${st.contract}\n` : ''}`;
  const link = el('a', { href: URL.createObjectURL(new Blob([file], { type: 'text/plain' })), download: `quotelock-testnet-${short(owner.publicKey()).replace('…', '-')}.txt` });
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

/** What the header button opens. */
function openWallet() {
  const current = address();
  const freighter = button(say('Kết nối Freighter', 'Connect Freighter'), () => { closeAll(); connectFreighter().catch(explain); });
  if (!current) return dialog(
    text(say('Ví là chủ tài khoản: đặt ngân sách cho agent, thu hồi agent, rút tiền.', 'The wallet owns the account: it sets the agent’s budget, revokes the agent and withdraws.')),
    button(say('Tạo ví tạm (không cần cài gì)', 'Create a temporary wallet (nothing to install)'), () => { closeAll(); useTemporary(); }, solid), freighter);
  const copy = button(say('Sao chép địa chỉ', 'Copy address'), () => navigator.clipboard.writeText(current).then(() => { copy.textContent = say('Đã sao chép', 'Copied'); }));
  return dialog(
    text(st.wallet ? say('Ví Freighter', 'Freighter wallet') : say('Ví tạm trong trình duyệt này', 'Temporary wallet in this browser'), 'font-weight:700'),
    text(current, 'font:12px monospace;word-break:break-all'), copy,
    ...st.wallet ? [button(say('Chuyển sang ví tạm', 'Switch to a temporary wallet'), () => { closeAll(); useTemporary(); })]
      : [button(say('Tải khóa về máy', 'Download the key'), downloadKey, solid),
        text(say('Khóa testnet. Có thể nhập vào Freighter để dùng tiếp. Ai có file này điều khiển được ví.', 'A testnet key. It can be imported into Freighter. Whoever has the file controls the wallet.'), small),
        freighter]);
}

const status = el('span', { role: 'status' });
let working = false;
/** Run one owner action at a time and say what happened. */
async function act(label, job) {
  if (working) return;
  working = true;
  status.textContent = `${label}…`;
  try {
    const hash = await job();
    status.replaceChildren(`${label}: ${say('xong', 'done')}. `, el('a', { href: `https://stellar.expert/explorer/testnet/tx/${hash}`, target: '_blank', rel: 'noopener', textContent: say('giao dịch', 'transaction'), style: 'color:inherit' }));
  } catch (e) { status.textContent = `${label} ${say('lỗi', 'failed')}: ${e.message.split('\n')[0].slice(0, 160)}`; }
  working = false;
}
const owner = (fn, ...args) => call(kp('owner'), st.contract, fn, ...args).then(r => r.hash);

export function mountOwnerPanel() {
  // The button itself is in the app header.
  globalThis.quotelockWallet = { address, connect: openWallet };
  const who = el('b'), budgetLabel = el('span'), set = button('', null), take = button('', null);
  const daily = el('input', { type: 'number', min: '0', step: '1', value: '20', ariaLabel: 'Daily budget', style: `${style};width:80px;cursor:text` });
  set.onclick = () => act(set.textContent, () => {
    const xlm = Number(daily.value);
    if (!(xlm >= 0 && xlm <= 1e6)) throw new Error(say('nhập một con số', 'enter a number'));
    return owner('set_daily', i128(BigInt(Math.round(xlm * 1e7))));
  });
  take.onclick = () => act(take.textContent, () => owner('withdraw', addr(kp('owner').publicKey()), i128(token().price * 10n)));
  const controls = el('span', { style: 'display:inline-flex;gap:8px;flex-wrap:wrap;align-items:center' }, budgetLabel, daily, set, take);
  const panel = el('div', { style: 'display:flex;gap:12px;flex-wrap:wrap;justify-content:center;align-items:center;padding:16px;border:1px solid rgba(128,128,128,.3);border-radius:16px;font:13px system-ui' }, who, controls, status);
  const put = (node, value) => { if (node.textContent !== value) node.textContent = value; };
  const show = () => {
    const current = address();
    put(who, !current ? say('Chưa có ví: bấm nút ví ở góc trên bên phải.', 'No wallet yet: use the button at the top right.')
      : `${say('Chủ tài khoản', 'Owner')}: ${st.wallet ? 'Freighter' : say('ví tạm', 'temporary wallet')} ${short(current)}`);
    put(budgetLabel, say(`Ngân sách ngày (${token().code})`, `Daily budget (${token().code})`));
    put(set, say('Đặt ngân sách', 'Set budget'));
    put(take, say(`Rút ${Number(token().price) / 1e6} ${token().code}`, `Withdraw ${Number(token().price) / 1e6} ${token().code}`));
    controls.style.display = st.ready ? 'inline-flex' : 'none';
  };
  show();
  setInterval(() => {   // the app renders its slot after this script runs
    const slot = document.getElementById('owner-panel');
    if (slot && panel.parentNode !== slot) slot.append(panel);
    show();
  }, 300);
}
