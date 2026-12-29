// What the running action is doing right now, so the screen can say what it is waiting for.
let steps = [], round = 0;
export const begin = () => { steps = []; round = 0; };
export const setRound = i => { round = i; };
/** `key` is a translation key of the UI. Each step is recorded at the moment it really starts. */
export const step = key => { steps.push({ key, ...(round && { round }) }); };
export const current = () => ({ steps, round });
