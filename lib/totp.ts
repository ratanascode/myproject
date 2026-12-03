// Minimal RFC 6238 TOTP (used for 2-factor login in demo mode; Supabase mode uses Supabase MFA).
const B32 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';

export function randomSecret(len = 20) {
  const bytes = crypto.getRandomValues(new Uint8Array(len));
  let bits = '', out = '';
  bytes.forEach((b) => (bits += b.toString(2).padStart(8, '0')));
  for (let i = 0; i + 5 <= bits.length; i += 5) out += B32[parseInt(bits.slice(i, i + 5), 2)];
  return out;
}

function b32decode(s: string) {
  let bits = '';
  s.replace(/=+$/, '').toUpperCase().split('').forEach((c) => {
    const v = B32.indexOf(c); if (v >= 0) bits += v.toString(2).padStart(5, '0');
  });
  const out = new Uint8Array(Math.floor(bits.length / 8));
  for (let i = 0; i < out.length; i++) out[i] = parseInt(bits.slice(i * 8, i * 8 + 8), 2);
  return out;
}

async function hotp(secret: string, counter: number) {
  const key = await crypto.subtle.importKey('raw', b32decode(secret), { name: 'HMAC', hash: 'SHA-1' }, false, ['sign']);
  const buf = new ArrayBuffer(8);
  const view = new DataView(buf);
  view.setUint32(0, Math.floor(counter / 2 ** 32));
  view.setUint32(4, counter >>> 0);
  const h = new Uint8Array(await crypto.subtle.sign('HMAC', key, buf));
  const o = h[h.length - 1] & 15;
  const code = ((h[o] & 127) << 24) | (h[o + 1] << 16) | (h[o + 2] << 8) | h[o + 3];
  return String(code % 1e6).padStart(6, '0');
}

export async function verifyTotp(secret: string, code: string) {
  const c = Math.floor(Date.now() / 30000);
  for (const d of [-1, 0, 1]) if ((await hotp(secret, c + d)) === code.trim()) return true;
  return false;
}

export const otpauthUri = (secret: string, account: string, issuer = 'Sales CRM') =>
  `otpauth://totp/${encodeURIComponent(issuer)}:${encodeURIComponent(account)}?secret=${secret}&issuer=${encodeURIComponent(issuer)}`;
