import { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import type { ActivityCategory, ActivityLogRecord } from '../../types/aether';

interface ActivitySectionProps {
  logs: ActivityLogRecord[];
}

export function ActivitySection({ logs }: ActivitySectionProps) {
  const [category, setCategory] = useState<'all' | ActivityCategory>('all');

  const filtered = useMemo(() => {
    if (category === 'all') return logs;
    return logs.filter((l) => l.category === category);
  }, [logs, category]);

  const handleExport = () => {
    const blob = new Blob([JSON.stringify(filtered, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `aether-activity-audit-${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Auditable Activity Ledger</h1>
          <p className="text-sm text-slate-600 mt-1">
            Append-only execution and safety log secured by immutable Firestore rules. Every run,
            memory approval, and emergency halt is recorded with timestamps.
          </p>
        </div>

        <button
          type="button"
          onClick={handleExport}
          disabled={filtered.length === 0}
          className="glass-control inline-flex items-center gap-2 px-4 py-2 rounded-full disabled:opacity-45 text-xs font-medium text-slate-800 hover:text-slate-950 transition-colors"
        >
          <Download className="w-3.5 h-3.5" />
          <span>Export JSON</span>
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-1 p-1 glass-control rounded-full w-fit">
        {(['all', 'chat', 'task', 'research', 'memory', 'safety', 'settings'] as const).map((cat) => (
          <button
            key={cat}
            type="button"
            onClick={() => setCategory(cat)}
            className={`px-3.5 py-1.5 text-xs font-medium rounded-full capitalize transition-colors whitespace-nowrap ${
              category === cat
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            {cat}
          </button>
        ))}
      </div>

      {filtered.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-800">No audit entries in this category</div>
          <p className="text-xs text-slate-500">
            Activity entries are written automatically as you interact with AETHER Core.
          </p>
        </div>
      ) : (
        <div className="glass-surface rounded-2xl overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-900/[0.08] text-xs text-slate-500">
                <th className="py-3 px-4 font-semibold">Timestamp</th>
                <th className="py-3 px-4 font-semibold">Actor</th>
                <th className="py-3 px-4 font-semibold">Action</th>
                <th className="py-3 px-4 font-semibold">Outcome</th>
                <th className="py-3 px-4 font-semibold">Details</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-900/[0.07] text-xs">
              {filtered.map((entry) => (
                <tr key={entry.id} className="hover:bg-white/60 transition-colors">
                  <td className="py-3 px-4 font-mono tabular-nums text-slate-500 whitespace-nowrap">
                    {new Date(entry.createdAt).toLocaleString([], {
                      month: 'short',
                      day: '2-digit',
                      hour: '2-digit',
                      minute: '2-digit',
                      second: '2-digit',
                    })}
                  </td>
                  <td className="py-3 px-4 font-mono text-slate-700 whitespace-nowrap">
                    {entry.actor}
                  </td>
                  <td className="py-3 px-4 text-slate-900 font-medium whitespace-nowrap">
                    {entry.action}
                  </td>
                  <td
                    className={`py-3 px-4 font-mono font-semibold whitespace-nowrap ${
                      entry.outcome === 'success'
                        ? 'text-emerald-700'
                        : entry.outcome === 'halted' || entry.outcome === 'error'
                          ? 'text-rose-700'
                          : 'text-amber-700'
                    }`}
                  >
                    {entry.outcome.replace('_', ' ')}
                  </td>
                  <td className="py-3 px-4 text-slate-600 max-w-md truncate" title={entry.details}>
                    {entry.details}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
