'use client';
import { db } from './db';
import { toast } from '@/components/Toast';

/**
 * Delete rows now and offer "Undo" for a few seconds.
 * `also` = rows in other tables that the database removes together with them (restored first on undo… after the parent).
 */
export async function deleteWithUndo(o: {
  table: string; rows: any[]; label: string;
  also?: { table: string; rows: any[] }[];
  audit?: (action: string, entity: string, id?: string, details?: string) => Promise<void>;
  onUndone?: () => void;
}) {
  const ids = o.rows.map((r) => r.id);
  try {
    await db.remove(o.table, ids);
  } catch (e: any) { toast('Could not delete: ' + (e.message || e), 'bad'); return false; }
  await o.audit?.('delete', o.table, ids.join(','), o.label);
  toast(`${o.label} deleted`, 'ok', {
    life: 7000,
    action: {
      label: 'Undo',
      onClick: async () => {
        try {
          await db.upsert(o.table, o.rows);
          for (const a of o.also || []) if (a.rows.length) await db.upsert(a.table, a.rows);
          await o.audit?.('restore', o.table, ids.join(','), o.label);
          toast(`${o.label} restored`);
          o.onUndone?.();
        } catch (e: any) { toast('Could not undo: ' + (e.message || e), 'bad'); }
      },
    },
  });
  return true;
}
