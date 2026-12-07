'use client';
import Crud from '@/components/Crud';
import { Pill } from '@/components/ui';
import { useApp } from '@/lib/store';

export default function StaffPage() {
  const { data, money } = useApp();
  return (
    <Crud kind="staff" title="Staff" sub="The PIN is used to check in by QR (Mini App → Staff check-in QR)." search={(r) => r.name + ' ' + (r.phone || '')}
      sort={(a, b) => a.name.localeCompare(b.name)}
      defaults={() => ({ name: '', role: 'Barista', pin: String(1000 + Math.floor(Math.random() * 9000)), shift_start: '07:00', shift_end: '15:00', wage_hour: 1.5, active: true })}
      fields={[
        { key: 'name', label: 'Name', required: true, half: true }, { key: 'role', label: 'Role', half: true },
        { key: 'phone', label: 'Phone', half: true }, { key: 'pin', label: 'PIN', half: true, required: true, hint: '4 digits, different for each person' },
        { key: 'shift_start', label: 'Shift start', type: 'time', half: true }, { key: 'shift_end', label: 'Shift end', type: 'time', half: true },
        { key: 'wage_hour', label: 'Wage / hour', type: 'number', half: true }, { key: 'active', label: 'Active', type: 'bool', half: true },
      ]}
      cols={[
        { label: 'Name', render: (r) => <div className="flex items-center gap-3"><div className="w-9 h-9 rounded-full bg-orange-100 text-orange-700 font-bold grid place-items-center">{r.name[0]}</div><div><div className="font-semibold">{r.name}</div><div className="text-stone-500">{r.phone}</div></div></div> },
        { label: 'Role', render: (r) => r.role },
        { label: 'Shift', render: (r) => `${r.shift_start || '–'} – ${r.shift_end || '–'}` },
        { label: 'Wage / hour', render: (r) => r.wage_hour ? money(r.wage_hour) : '—' },
        { label: 'PIN', render: (r) => <span className="font-mono text-stone-400">{r.pin ? '••' + r.pin.slice(-2) : '—'}</span> },
        { label: 'Status', render: (r) => { const on = data.attendance.some((a: any) => a.staff_id === r.id && !a.out); return r.active === false ? <Pill>Inactive</Pill> : on ? <Pill tone="green">● At work</Pill> : <Pill tone="stone">Off</Pill>; } },
      ]} />
  );
}
