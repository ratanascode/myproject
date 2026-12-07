'use client';
import { useMemo, useState } from 'react';
import { useApp } from '@/lib/store';
import { uid } from '@/lib/db';
import { Btn, Card, Empty, PageHead, Pill, inputCls } from '@/components/ui';
import { attendanceInfo } from '@/lib/report';
import { fmtDate, fmtTime, r2, today } from '@/lib/utils';
import type { Attendance, Staff } from '@/lib/types';
import Link from 'next/link';

export default function AttendancePage() {
  const { data, t, put, shop, money, me } = useApp();
  const [month, setMonth] = useState(today().slice(0, 7));
  const staff = (data.staff as Staff[]).filter((s) => s.active !== false);
  const smap = new Map((data.staff as Staff[]).map((s) => [s.id, s]));
  const grace = shop!.settings.late_grace_min ?? 5;
  const att = data.attendance as Attendance[];
  const d = today();

  const toggle = async (s: Staff) => {
    const open = att.find((a) => a.staff_id === s.id && a.date === d && !a.out);
    if (open) await put('attendance', { ...open, out: new Date().toISOString() });
    else await put('attendance', { id: uid(), staff_id: s.id, staff_name: s.name, date: d, in: new Date().toISOString() });
  };

  const rows = att.filter((a) => a.date.startsWith(month)).sort((a, b) => b.in.localeCompare(a.in));
  const summary = useMemo(() => staff.map((s) => {
    const mine = rows.filter((a) => a.staff_id === s.id);
    const info = mine.map((a) => attendanceInfo(a, s, grace));
    const hours = r2(info.reduce((x, i) => x + i.hours, 0));
    return { s, days: new Set(mine.map((a) => a.date)).size, late: info.filter((i) => i.lateMin > 0).length, lateMin: info.reduce((x, i) => x + i.lateMin, 0), ot: info.reduce((x, i) => x + i.overtime, 0), hours, pay: r2(hours * (s.wage_hour || 0)) };
  }), [rows, staff, grace]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="space-y-5">
      <PageHead title={t('Staff attendance')} sub={`Late after ${grace} min grace. Staff check in by scanning the QR in Mini App.`}>
        {me?.role !== 'cashier' && <Link href="/mini-app#checkin"><Btn kind="ghost">QR</Btn></Link>}
        <input type="month" className={inputCls + ' w-auto'} value={month} onChange={(e) => setMonth(e.target.value)} />
      </PageHead>

      <div className="grid sm:grid-cols-2 xl:grid-cols-4 gap-3">
        {staff.map((s) => {
          const todays = att.filter((a) => a.staff_id === s.id && a.date === d).sort((a, b) => a.in.localeCompare(b.in));
          const open = todays.find((a) => !a.out);
          const first = todays[0];
          const info = first ? attendanceInfo(first, s, grace) : null;
          return (
            <Card key={s.id} className="p-4">
              <div className="flex items-center gap-3">
                <div className="w-11 h-11 rounded-full bg-orange-100 text-orange-700 font-bold grid place-items-center text-lg">{s.name[0]}</div>
                <div className="flex-1"><div className="font-semibold">{s.name}</div><div className="text-xs text-stone-500">{t('Shift')} {s.shift_start}–{s.shift_end}</div></div>
                {open ? <Pill tone="green">● {t('In')}</Pill> : first ? <Pill>{t('Out')}</Pill> : <Pill tone="stone">—</Pill>}
              </div>
              <div className="mt-3 text-sm text-stone-600 flex gap-3">
                <span>{t('In')}: <b>{fmtTime(first?.in)}</b></span><span>{t('Out')}: <b>{fmtTime(todays[todays.length - 1]?.out)}</b></span>
                {info && info.lateMin > 0 && <span className="text-red-600 font-semibold">{t('Late')} {info.lateMin}m</span>}
              </div>
              <Btn kind={open ? 'ghost' : 'dark'} className="w-full mt-3" onClick={() => toggle(s)}>{open ? t('Check out') : t('Check in')}</Btn>
            </Card>
          );
        })}
      </div>

      <Card className="overflow-x-auto">
        <div className="p-4 font-bold">Summary · {month}</div>
        <table className="w-full text-sm">
          <thead><tr className="text-left text-stone-500 bg-stone-50"><th className="px-4 py-2">{t('Name')}</th><th className="px-4 py-2">Days</th><th className="px-4 py-2">{t('Hours')}</th><th className="px-4 py-2">{t('Late')}</th><th className="px-4 py-2">{t('Overtime')}</th><th className="px-4 py-2 text-right">Wage</th></tr></thead>
          <tbody className="divide-y divide-stone-100">
            {summary.map((x) => <tr key={x.s.id}><td className="px-4 py-2 font-semibold">{x.s.name}</td><td className="px-4 py-2">{x.days}</td><td className="px-4 py-2">{x.hours}h</td><td className="px-4 py-2">{x.late ? <span className="text-red-600">{x.late}× ({x.lateMin} min)</span> : '—'}</td><td className="px-4 py-2">{x.ot ? `${Math.floor(x.ot / 60)}h ${x.ot % 60}m` : '—'}</td><td className="px-4 py-2 text-right font-bold">{money(x.pay)}</td></tr>)}
          </tbody>
        </table>
      </Card>

      <Card className="overflow-x-auto">
        <div className="p-4 font-bold">Log</div>
        {!rows.length ? <Empty>No check-ins this month.</Empty> : (
          <table className="w-full text-sm">
            <thead><tr className="text-left text-stone-500 bg-stone-50"><th className="px-4 py-2">{t('Date')}</th><th className="px-4 py-2">{t('Name')}</th><th className="px-4 py-2">{t('In')}</th><th className="px-4 py-2">{t('Out')}</th><th className="px-4 py-2">{t('Hours')}</th><th className="px-4 py-2">{t('Late')}</th><th className="px-4 py-2">{t('Overtime')}</th></tr></thead>
            <tbody className="divide-y divide-stone-100">
              {rows.slice(0, 300).map((a) => { const s = smap.get(a.staff_id); const i = attendanceInfo(a, s, grace); return (
                <tr key={a.id}><td className="px-4 py-2">{fmtDate(a.date)}</td><td className="px-4 py-2 font-semibold">{s?.name || a.staff_name}</td><td className="px-4 py-2">{fmtTime(a.in)}</td><td className="px-4 py-2">{fmtTime(a.out)}</td><td className="px-4 py-2">{a.out ? i.hours + 'h' : '—'}</td><td className="px-4 py-2">{i.lateMin > 0 ? <span className="text-red-600 font-semibold">{i.lateMin} min</span> : '—'}</td><td className="px-4 py-2">{i.overtime > 0 ? i.overtime + ' min' : '—'}</td></tr>
              ); })}
            </tbody>
          </table>
        )}
      </Card>
    </div>
  );
}
