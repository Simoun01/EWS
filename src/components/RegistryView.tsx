import { useMemo, useState } from 'react';
import { Search, Users, MessageSquareText, Volume2 } from 'lucide-react';
import type {
  Barangay,
  Lgu,
  SirenLog,
  SmsLog,
  StaffAccount,
  Subscriber,
} from '../types/ews';
import { formatShortDateTime } from '../utils/validation';
import { AlertLevelTag } from './AlertBadge';
import { AppHeader, SimulationNotice } from './AppHeader';

interface RegistryViewProps {
  currentUser: StaffAccount;
  lgus: Lgu[];
  barangays: Barangay[];
  subscribers: Subscriber[];
  smsLogs: SmsLog[];
  sirenLogs: SirenLog[];
  onBackToAdmin: () => void;
  onOpenActions?: () => void;
  onLaunchLedwall: () => void;
  onSignOut: () => void;
}

export function RegistryView({
  currentUser,
  lgus,
  barangays,
  subscribers,
  smsLogs,
  sirenLogs,
  onBackToAdmin,
  onOpenActions,
  onLaunchLedwall,
  onSignOut,
}: RegistryViewProps) {
  const [tab, setTab] = useState<'subscribers' | 'sms' | 'siren'>('subscribers');
  const [query, setQuery] = useState('');
  const [lguFilter, setLguFilter] = useState('all');

  const lguMap = useMemo(() => new Map(lgus.map((l) => [l.id, l.name])), [lgus]);
  const brgyMap = useMemo(() => new Map(barangays.map((b) => [b.id, b.name])), [barangays]);
  const q = query.trim().toLowerCase();
  const qCompact = q.replace(/[\s\-()]/g, '');
  const qPhoneTail = qCompact.startsWith('09')
    ? qCompact.slice(1)
    : qCompact.startsWith('+639')
      ? qCompact.slice(3)
      : qCompact;

  const phoneMatches = (phone: string) => {
    const p = phone.toLowerCase();
    return (
      p.includes(q) ||
      (qPhoneTail.length >= 4 && p.replace(/\D/g, '').includes(qPhoneTail.replace(/\D/g, '')))
    );
  };

  const filteredSubs = useMemo(
    () =>
      subscribers.filter((s) => {
        if (lguFilter !== 'all' && s.lguId !== lguFilter) return false;
        if (!q) return true;
        return (
          phoneMatches(s.phone) ||
          (s.name ?? '').toLowerCase().includes(q) ||
          (lguMap.get(s.lguId) ?? '').toLowerCase().includes(q) ||
          (brgyMap.get(s.barangayId) ?? '').toLowerCase().includes(q)
        );
      }),
    [subscribers, lguFilter, q, qPhoneTail, lguMap, brgyMap]
  );

  const filteredSms = useMemo(
    () =>
      smsLogs.filter((m) => {
        if (lguFilter !== 'all' && m.lguId !== lguFilter) return false;
        if (!q) return true;
        return (
          phoneMatches(m.phone) ||
          m.text.toLowerCase().includes(q) ||
          (lguMap.get(m.lguId) ?? '').toLowerCase().includes(q)
        );
      }),
    [smsLogs, lguFilter, q, qPhoneTail, lguMap]
  );

  return (
    <div className="min-h-screen bg-[#060E18] text-slate-100 flex flex-col">
      <AppHeader
        currentUser={currentUser}
        activePage="registry"
        onNavigateActions={onOpenActions}
        subtitle="Subscriber Registry & Pilot Send Logs"
        onNavigateAdmin={onBackToAdmin}
        onNavigateRegistry={() => {}}
        onLaunchLedwall={onLaunchLedwall}
        onSignOut={onSignOut}
        onBack={onBackToAdmin}
      />

      <main className="flex-1 max-w-[1440px] w-full mx-auto px-4 sm:px-6 py-6 space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <p className="text-xs font-semibold text-[#E6AE46] mb-1">
              Internal Staff · Pilot Registry &amp; Logs
            </p>
            <h1 className="font-display text-2xl sm:text-3xl font-bold text-white">
              Subscriber Registry &amp; SMS Log
            </h1>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative">
              <Search className="w-4 h-4 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" aria-hidden="true" />
              <label htmlFor="registry-search" className="sr-only">
                Search subscribers or SMS logs
              </label>
              <input
                id="registry-search"
                type="search"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Search phone, name, barangay..."
                className="h-10 pl-9 pr-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white placeholder-slate-500 w-64"
              />
            </div>

            <label htmlFor="registry-lgu" className="sr-only">
              Filter by LGU
            </label>
            <select
              id="registry-lgu"
              value={lguFilter}
              onChange={(e) => setLguFilter(e.target.value)}
              className="h-10 px-3 rounded-lg bg-[#081523] border border-[#5B98C3]/35 text-sm text-white"
            >
              <option value="all">All 18 LGUs</option>
              {lgus.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>
          </div>
        </div>

        {/* Tab Selector */}
        <div className="flex flex-wrap items-center gap-2 border-b border-[#5B98C3]/20 pb-3">
          <button
            type="button"
            onClick={() => setTab('subscribers')}
            className={`inline-flex items-center gap-2 px-4 h-10 rounded-lg text-sm font-semibold cursor-pointer ${
              tab === 'subscribers'
                ? 'bg-[#244E78] text-white'
                : 'text-slate-300 hover:bg-[#102033]'
            }`}
          >
            <Users className="w-4 h-4" aria-hidden="true" />
            <span>Subscribers ({filteredSubs.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('sms')}
            className={`inline-flex items-center gap-2 px-4 h-10 rounded-lg text-sm font-semibold cursor-pointer ${
              tab === 'sms' ? 'bg-[#244E78] text-white' : 'text-slate-300 hover:bg-[#102033]'
            }`}
          >
            <MessageSquareText className="w-4 h-4" aria-hidden="true" />
            <span>Pilot SMS Log ({filteredSms.length})</span>
          </button>
          <button
            type="button"
            onClick={() => setTab('siren')}
            className={`inline-flex items-center gap-2 px-4 h-10 rounded-lg text-sm font-semibold cursor-pointer ${
              tab === 'siren' ? 'bg-[#244E78] text-white' : 'text-slate-300 hover:bg-[#102033]'
            }`}
          >
            <Volume2 className="w-4 h-4" aria-hidden="true" />
            <span>Siren Stub Log ({sirenLogs.length})</span>
          </button>
        </div>

        {/* Table Content */}
        <section className="rounded-xl bg-[#102033] border border-[#5B98C3]/25 overflow-hidden">
          {tab === 'subscribers' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#0B1929] text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Mobile Number</th>
                    <th className="px-4 py-3 font-medium">Name</th>
                    <th className="px-4 py-3 font-medium">LGU</th>
                    <th className="px-4 py-3 font-medium">Barangay</th>
                    <th className="px-4 py-3 font-medium">Min Level</th>
                    <th className="px-5 py-3 font-medium text-right">Registered</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#5B98C3]/15">
                  {filteredSubs.length === 0 ? (
                    <tr>
                      <td colSpan={6} className="px-5 py-8 text-center text-slate-400">
                        {subscribers.length === 0
                          ? 'No subscribers registered yet. Open Public SMS Registration to add a real entry.'
                          : 'No subscribers match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredSubs.map((s) => (
                      <tr key={s.id} className="hover:bg-[#152A42]/60">
                        <td className="px-5 py-3 font-mono-num text-white whitespace-nowrap">
                          {s.phone}
                        </td>
                        <td className="px-4 py-3 text-slate-200">{s.name || '—'}</td>
                        <td className="px-4 py-3 text-white font-medium whitespace-nowrap">
                          {lguMap.get(s.lguId) ?? s.lguId}
                        </td>
                        <td className="px-4 py-3 text-slate-300 whitespace-nowrap">
                          {brgyMap.get(s.barangayId) ?? s.barangayId}
                        </td>
                        <td className="px-4 py-3">
                          <AlertLevelTag level={s.minLevel} size="sm" />
                        </td>
                        <td className="px-5 py-3 text-right font-mono-num text-xs text-slate-400 whitespace-nowrap">
                          {formatShortDateTime(s.createdAt)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'sms' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#0B1929] text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Phone</th>
                    <th className="px-4 py-3 font-medium">LGU</th>
                    <th className="px-4 py-3 font-medium">Message Text</th>
                    <th className="px-4 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#5B98C3]/15">
                  {filteredSms.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                        {smsLogs.length === 0
                          ? 'No SMS log entries yet. Issue an advisory from any LGU screen after registering subscribers.'
                          : 'No pilot SMS logs match your search.'}
                      </td>
                    </tr>
                  ) : (
                    filteredSms.map((m) => (
                      <tr key={m.id} className="hover:bg-[#152A42]/60">
                        <td className="px-5 py-3 font-mono-num text-white whitespace-nowrap">
                          {m.phone}
                        </td>
                        <td className="px-4 py-3 text-slate-200 whitespace-nowrap">
                          {lguMap.get(m.lguId) ?? m.lguId}
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300 max-w-md">{m.text}</td>
                        <td className="px-4 py-3 text-xs text-[#4ADE80] whitespace-nowrap">
                          {m.status}
                        </td>
                        <td className="px-5 py-3 text-right font-mono-num text-xs text-slate-400 whitespace-nowrap">
                          {formatShortDateTime(m.timestamp)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}

          {tab === 'siren' && (
            <div className="overflow-x-auto">
              <table className="w-full text-sm text-left">
                <thead className="bg-[#0B1929] text-xs text-slate-400">
                  <tr>
                    <th className="px-5 py-3 font-medium">Node ID</th>
                    <th className="px-4 py-3 font-medium">LGU</th>
                    <th className="px-4 py-3 font-medium">Level</th>
                    <th className="px-4 py-3 font-medium">Triggered By</th>
                    <th className="px-5 py-3 font-medium text-right">Timestamp</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#5B98C3]/15">
                  {sirenLogs.length === 0 ? (
                    <tr>
                      <td colSpan={5} className="px-5 py-8 text-center text-slate-400">
                        No siren activations logged in this session yet. Issue an advisory from any LGU screen to log a siren relay stub.
                      </td>
                    </tr>
                  ) : (
                    sirenLogs.map((sr) => (
                      <tr key={sr.id} className="hover:bg-[#152A42]/60">
                        <td className="px-5 py-3 font-mono-num text-white">{sr.nodeId}</td>
                        <td className="px-4 py-3 text-slate-200">{lguMap.get(sr.lguId) ?? sr.lguId}</td>
                        <td className="px-4 py-3">
                          <AlertLevelTag level={sr.level} size="sm" />
                        </td>
                        <td className="px-4 py-3 text-xs text-slate-300">{sr.triggeredBy}</td>
                        <td className="px-5 py-3 text-right font-mono-num text-xs text-slate-400">
                          {formatShortDateTime(sr.timestamp)}
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </section>

        <SimulationNotice />
      </main>
    </div>
  );
}
