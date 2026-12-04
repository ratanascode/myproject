// Server-side: read the public branding (company name, app name) for the page title and the installed-app name.
export interface Branding { name: string; shortName: string; tagline?: string }

export async function getBranding(): Promise<Branding> {
  const fallback: Branding = { name: 'Sales CRM', shortName: 'Sales CRM' };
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
    const name = company || app || fallback.name;
    return { name, shortName: app || company || fallback.shortName, tagline: b?.company?.tagline };
  } catch { return fallback; }
}
