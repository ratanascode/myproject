'use client';
import { useParams } from 'next/navigation';
import { useEffect, useState } from 'react';
import { db, supabase } from '@/lib/db';
import { Postcard } from '@/components/Postcard';
import { LinesSkeleton } from '@/components/ui';

export default function SharePage() {
  const { token } = useParams<{ token: string }>();
  const [state, setState] = useState<{ payload?: any; err?: string }>({});
  useEffect(() => {
    (async () => {
      let row: any = null;
      if (supabase) {
        const { data } = await supabase.rpc('get_share', { p_token: token });
        row = Array.isArray(data) ? data[0] : data;
      } else row = (await db.list('share_links', { token }))[0];
      if (!row) return setState({ err: 'This link is invalid.' });
      if (row.expires_at && new Date(row.expires_at) < new Date()) return setState({ err: 'This link has expired.' });
      setState({ payload: row.payload });
    })();
  }, [token]);
  return (
    <div className="min-h-screen grid place-items-center p-4 bg-panel">
      {state.err ? <p className="text-sm text-muted">{state.err}</p> : state.payload ? (
        <div className="overflow-x-auto max-w-full"><div className="shadow-lg w-max"><Postcard d={state.payload} /></div></div>
      ) : <div className="surface w-[min(92vw,560px)] p-5"><LinesSkeleton lines={6} /></div>}
    </div>
  );
}
