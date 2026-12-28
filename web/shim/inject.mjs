export { Buffer } from 'buffer';
export const process = { env: { STATE_DIR: '/state' }, platform: 'browser', versions: {}, nextTick: f => queueMicrotask(f) };
