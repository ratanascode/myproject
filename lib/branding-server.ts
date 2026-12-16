// Server-side: read the public branding (company name, app name, logo) for the page title,
// the installed-app name and the app icons.
import { createHash } from 'crypto';

export interface Branding { name: string; shortName: string; tagline?: string; logo?: string; logoV: string; skin?: string }

export async function getBranding(): Promise<Branding> {
  const fallback: Branding = { name: 'Sales CRM', shortName: 'Sales CRM', logoV: 'default' };
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  if (!url || !key) return fallback;
  try {
    const res = await fetch(`${url}/rest/v1/rpc/public_branding`, {
      method: 'POST', headers: { apikey: key, Authorization: `Bearer ${key}`, 'Content-Type': 'application/json' }, body: '{}',
      next: { revalidate: 300 },
    });
    if (!res.ok) return fallback;
    const b = await res.json();
    const company = b?.company?.name?.trim();
    const app = b?.labels?.app_name?.en?.trim();
    const name = app || company || fallback.name; // the app's own name first; the company name stays for documents
    const logo: string | undefined = typeof b?.company?.logo === 'string' && b.company.logo.startsWith('data:image/') ? b.company.logo : undefined;
    // a short fingerprint of the logo, so phones and computers fetch new icons when the logo changes
    const logoV = logo ? createHash('sha1').update(logo).digest('hex').slice(0, 10) : 'default';
    return { name, shortName: app || company || fallback.shortName, tagline: b?.company?.tagline, logo, logoV, skin: b?.skin || undefined };
  } catch { return fallback; }
}
