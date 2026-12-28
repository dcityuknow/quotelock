export default { randomBytes: n => Buffer.from(globalThis.crypto.getRandomValues(new Uint8Array(n))) };
