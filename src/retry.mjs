/** The network answers TRY_AGAIN_LATER when it is busy: nothing was accepted, so sending the same transaction again is safe. */
export async function sendWhenFree(rpc, tx, { attempts = 4, wait = 2000 } = {}) {
  let sent;
  for (let i = 1; i <= attempts; i++) {
    sent = await rpc.sendTransaction(tx);
    if (sent.status !== 'TRY_AGAIN_LATER') break;
    if (i < attempts) await new Promise(done => setTimeout(done, i * wait));
  }
  return sent;
}
