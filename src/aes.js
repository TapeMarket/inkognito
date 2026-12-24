// Browser replacement for the Node AES calls in the upstream helper. Same wire format.
import {gcm as gcmCipher, ctr as ctrCipher} from '@noble/ciphers/aes.js';
const rand = n => crypto.getRandomValues(new Uint8Array(n));
const join = a => { const o = new Uint8Array(a.reduce((n, x) => n + x.length, 0)); let i = 0; for (const x of a) { o.set(x, i); i += x.length; } return o; };
const cut = (b, like) => { let i = 0; return like.map(x => b.slice(i, i += x.length)); };
export const aes = {
  gcm: {
    encrypt(plain, key) { const iv = rand(16), body = join(plain), out = gcmCipher(key, iv).encrypt(body); return [join([iv, out.slice(body.length)]), ...cut(out, plain)]; },
    decrypt(c, key) { const rest = c.slice(1).map(x => new Uint8Array(x)); return cut(gcmCipher(key, c[0].slice(0, 16)).decrypt(join([...rest, c[0].slice(16, 32)])), rest); },
  },
  ctr: {
    encrypt(plain, key) { const iv = rand(16); return [iv, ...cut(ctrCipher(key, iv).encrypt(join(plain)), plain)]; },
    decrypt(c, key) { const rest = c.slice(1).map(x => new Uint8Array(x)); return cut(ctrCipher(key, new Uint8Array(c[0])).decrypt(join(rest)), rest); },
  },
};
