'use client';
import { useEffect, useState } from 'react';
import { useApp } from '@/lib/store';
import { db } from '@/lib/db';
import { Badge, Btn, Denied, Empty, Input, PageHeader, Select } from '@/components/ui';
import { download, toCSV } from '@/lib/utils';
import type { AuditEntry } from '@/lib/types';
import { useDebounced } from '@/lib/useDebounced';

const TONE: Record<string, any> = { delete: 'bad', undo_import: 'bad', export: 'warn', share: 'warn', create: 'ok', import: 'ok' };

export default function Audit() {
  const { t, can, audit } = useApp();
  const [rows, setRows] = useState<AuditEntry[]>([]);
  const [qLive, setQ] = useState(''); const q = useDebounced(qLive); const [action, setAction] = useState(''); const [user, setUser] = useState('');
  const [limit, setLimit] = useState(200);
  useEffect(() => { db.list<AuditEntry>('audit_log').then((r) => setRows(r.sort((a, b) => (a.at < b.at ? 1 : -1)))); }, []);
  if (!can('audit')) return <Denied />;
  const actions = Array.from(new Set(rows.map((r) => r.action))).sort();
  const users = Array.from(new Set(rows.map((r) => r.user_name))).sort();
  const shown = rows.filter((r) => (!action || r.action === action) && (!user || r.user_name === user) && (!q || `${r.entity} ${r.details} ${r.entity_id}`.toLowerCase().includes(q.toLowerCase())));
  return (
    <div>
      <PageHeader title={t('audit')} subtitle="Who created, edited, deleted or exported what, and when"
        actions={can('audit', 'export') && <Btn onClick={async () => { download('activity-log.csv', toCSV(shown.map(({ id, ...r }) => r)), 'text/csv'); await audit('export', 'audit_log'); }}>{t('export')} CSV</Btn>} />
      <div className="flex flex-wrap gap-2 mb-3">
        <Input placeholder={t('search') + '…'} value={qLive} onChange={(e) => setQ(e.target.value)} className="max-w-xs" />
        <Select value={action} onChange={(e) => setAction(e.target.value)}><option value="">All actions</option>{actions.map((a) => <option key={a}>{a}</option>)}</Select>
        <Select value={user} onChange={(e) => setUser(e.target.value)}><option value="">All users</option>{users.map((a) => <option key={a}>{a}</option>)}</Select>
      </div>
      <div className="overflow-x-auto surface">
        <table className="tbl"><thead><tr><th>When</th><th>User</th><th>Action</th><th>What</th><th>Details</th></tr></thead>
          <tbody>{shown.slice(0, limit).map((r) => <tr key={r.id}><td className="whitespace-nowrap text-muted">{new Date(r.at).toLocaleString()}</td><td>{r.user_name}</td><td><Badge tone={TONE[r.action] || 'gray'}>{r.action}</Badge></td><td>{r.entity}</td><td className="text-muted">{r.details}</td></tr>)}</tbody></table>
        {!shown.length && <Empty>No activity.</Empty>}
      </div>
      {shown.length > limit && <button className="text-xs underline mt-2" onClick={() => setLimit(limit + 500)}>Show more</button>}
    </div>
  );
}
