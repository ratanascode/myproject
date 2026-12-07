/**
 * KHQR (Cambodia's national QR, EMVCo based). Any Bakong member bank app (ABA, ACLEDA, Wing…)
 * can scan it. You need your Bakong account ID, e.g. "yourname@aclb" (see your bank app → KHQR).
 * Test with a small amount first.
 */
const f = (tag: string, v: string) => tag + String(v.length).padStart(2, '0') + v;

function crc16(s: string) {
  let crc = 0xffff;
  for (let i = 0; i < s.length; i++) {
    crc ^= s.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, '0');
}

const ascii = (s: string, n: number) => s.normalize('NFKD').replace(/[^\x20-\x7e]/g, '').slice(0, n) || 'Shop';

export function khqrPayload(o: { bakongId: string; merchantName: string; city?: string; amount?: number; currency?: 'USD' | 'KHR' }) {
  const cur = o.currency || 'USD';
  const dynamic = !!o.amount && o.amount > 0;
  let s = f('00', '01') + f('01', dynamic ? '12' : '11');
  s += f('29', f('00', o.bakongId.trim()));
  s += f('52', '5999') + f('53', cur === 'USD' ? '840' : '116');
  if (dynamic) s += f('54', cur === 'USD' ? o.amount!.toFixed(2) : String(Math.round(o.amount!)));
  s += f('58', 'KH') + f('59', ascii(o.merchantName, 25)) + f('60', ascii(o.city || 'Phnom Penh', 15));
  if (dynamic) {
    const now = Date.now();
    s += f('99', f('00', String(now)) + f('01', String(now + 60 * 60 * 1000)));
  }
  s += '6304';
  return s + crc16(s);
}
