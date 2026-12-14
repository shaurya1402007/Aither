import { useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Bell,
  BellRing,
  CheckCircle2,
  Clock,
  Loader2,
  Play,
  Plus,
  RefreshCw,
  Trash2,
  Workflow,
} from 'lucide-react';
import type {
  AutomationWorkflowRecord,
  MacActionPayload,
  ReminderRecord,
} from '../../types/aether';

interface PersonalAutomationPanelProps {
  mode: 'reminders' | 'workflows';
  reminders: ReminderRecord[];
  workflows: AutomationWorkflowRecord[];
  macOnline: boolean;
  halted: boolean;
  runningWorkflowId: string | null;
  onCreateReminder: (input: {
    title: string;
    dueAt: string;
    notes?: string;
    repeat?: 'none' | 'daily' | 'weekly';
    macAction?: MacActionPayload | null;
  }) => void;
  onUpdateReminderStatus: (id: string, status: ReminderRecord['status']) => void;
  onDeleteReminder: (id: string) => void;
  onRunWorkflow: (workflow: AutomationWorkflowRecord) => Promise<void>;
  onCreateWorkflow: (input: {
    name: string;
    description: string;
    researchQuery?: string;
    videoQuery?: string;
    macAppName?: string;
    reminderTitle?: string;
  }) => void;
  onDeleteWorkflow: (id: string) => void;
}

export function PersonalAutomationPanel({
  mode,
  reminders,
  workflows,
  macOnline,
  halted,
  runningWorkflowId,
  onCreateReminder,
  onUpdateReminderStatus,
  onDeleteReminder,
  onRunWorkflow,
  onCreateWorkflow,
  onDeleteWorkflow,
}: PersonalAutomationPanelProps) {
  const [remTitle, setRemTitle] = useState('');
  const [remMinutes, setRemMinutes] = useState(15);
  const [remNotes, setRemNotes] = useState('');
  const [remOpenApp, setRemOpenApp] = useState('');
  const [remRepeat, setRemRepeat] = useState<'none' | 'daily' | 'weekly'>('none');
  const [notifPerm, setNotifPerm] = useState<string>(() =>
    typeof Notification !== 'undefined' ? Notification.permission : 'unsupported',
  );

  // Workflow builder state
  const [wfName, setWfName] = useState('');
  const [wfDesc, setWfDesc] = useState('');
  const [wfApp, setWfApp] = useState('');
  const [wfResearch, setWfResearch] = useState('');
  const [wfVideo, setWfVideo] = useState('');
  const [wfReminder, setWfReminder] = useState('');

  const requestBrowserNotifications = async () => {
    if (typeof Notification === 'undefined') return;
    try {
      const res = await Notification.requestPermission();
      setNotifPerm(res);
    } catch {
      // Ignore permission prompt errors
    }
  };

  const handleAddReminder = (e: FormEvent) => {
    e.preventDefault();
    if (!remTitle.trim() || halted) return;
    const dueAt = new Date(Date.now() + Math.max(1, remMinutes) * 60_000).toISOString();
    onCreateReminder({
      title: remTitle.trim(),
      dueAt,
      notes: remNotes.trim() || undefined,
      repeat: remRepeat,
      macAction: remOpenApp.trim()
        ? { action: 'open_app', appName: remOpenApp.trim() }
        : null,
    });
    setRemTitle('');
    setRemNotes('');
    setRemOpenApp('');
  };

  const handleAddWorkflow = (e: FormEvent) => {
    e.preventDefault();
    if (!wfName.trim() || halted) return;
    if (!wfApp.trim() && !wfResearch.trim() && !wfVideo.trim() && !wfReminder.trim()) return;
    onCreateWorkflow({
      name: wfName.trim(),
      description: wfDesc.trim() || 'Custom multi-step personal automation workflow.',
      macAppName: wfApp.trim() || undefined,
      researchQuery: wfResearch.trim() || undefined,
      videoQuery: wfVideo.trim() || undefined,
      reminderTitle: wfReminder.trim() || undefined,
    });
    setWfName('');
    setWfDesc('');
    setWfApp('');
    setWfResearch('');
    setWfVideo('');
    setWfReminder('');
  };

  if (mode === 'reminders') {
    return (
      <div className="space-y-5">
        <div className="glass-surface rounded-2xl p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2">
              <BellRing className="w-4 h-4 text-sky-600" />
              <div>
                <h2 className="text-sm font-semibold text-slate-950">
                  Voice &amp; Scheduled Reminders
                </h2>
                <p className="text-xs text-slate-600">
                  Say &ldquo;Remind me in 10 minutes to call Rahul&rdquo; or schedule an alert with an optional Mac app launch below.
                </p>
              </div>
            </div>

            {notifPerm !== 'granted' && notifPerm !== 'unsupported' && (
              <button
                type="button"
                onClick={() => void requestBrowserNotifications()}
                className="glass-control inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full text-xs font-medium text-slate-800"
              >
                <Bell className="w-3.5 h-3.5 text-sky-600" />
                <span>Enable Desktop Alerts</span>
              </button>
            )}
          </div>

          <form onSubmit={handleAddReminder} className="space-y-3">
            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Reminder Title
                </label>
                <input
                  type="text"
                  value={remTitle}
                  onChange={(e) => setRemTitle(e.target.value)}
                  disabled={halted}
                  placeholder="e.g., Join standup call, reply to Rahul, take a break"
                  className="w-full glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Fire in (minutes)
                </label>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={1}
                    max={10080}
                    value={remMinutes}
                    onChange={(e) => setRemMinutes(Math.max(1, Number(e.target.value) || 1))}
                    disabled={halted}
                    className="w-20 glass-input rounded-xl px-2.5 py-2 text-xs text-slate-900 focus:outline-none"
                  />
                  {[5, 15, 60].map((m) => (
                    <button
                      key={m}
                      type="button"
                      onClick={() => setRemMinutes(m)}
                      className="glass-control px-2 py-1.5 rounded-lg text-[11px] text-slate-700"
                    >
                      +{m}m
                    </button>
                  ))}
                </div>
              </div>
              <div className="md:col-span-3">
                <label className="block text-[11px] font-medium text-slate-600 mb-1">
                  Repeat
                </label>
                <select
                  value={remRepeat}
                  onChange={(e) => setRemRepeat(e.target.value as 'none' | 'daily' | 'weekly')}
                  className="w-full glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
                >
                  <option value="none">One-time</option>
                  <option value="daily">Daily</option>
                  <option value="weekly">Weekly</option>
                </select>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-12 gap-3">
              <div className="md:col-span-6">
                <input
                  type="text"
                  value={remNotes}
                  onChange={(e) => setRemNotes(e.target.value)}
                  disabled={halted}
                  placeholder="Optional notes..."
                  className="w-full glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
              </div>
              <div className="md:col-span-4">
                <input
                  type="text"
                  value={remOpenApp}
                  onChange={(e) => setRemOpenApp(e.target.value)}
                  disabled={halted}
                  placeholder="Optional Mac app to launch on alert (e.g., Mail, Zoom)"
                  className="w-full glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
                />
              </div>
              <div className="md:col-span-2">
                <button
                  type="submit"
                  disabled={!remTitle.trim() || halted}
                  className="w-full inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45"
                >
                  <Plus className="w-3.5 h-3.5" />
                  <span>Schedule</span>
                </button>
              </div>
            </div>
          </form>
        </div>

        <div className="space-y-2.5">
          {reminders.length === 0 ? (
            <div className="glass-surface rounded-2xl p-10 text-center text-xs text-slate-500">
              No scheduled reminders yet. Create one above or by voice.
            </div>
          ) : (
            reminders.map((rem) => {
              const dueDate = new Date(rem.dueAt);
              const isTriggered = rem.status === 'triggered';
              const isCompleted = rem.status === 'completed';
              return (
                <div
                  key={rem.id}
                  className={`glass-surface rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3 ${
                    isTriggered ? 'border border-amber-500/40' : ''
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0 flex-1">
                    {isCompleted ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-500 shrink-0 mt-0.5" />
                    ) : isTriggered ? (
                      <BellRing className="w-4 h-4 text-amber-500 shrink-0 mt-0.5 animate-pulse" />
                    ) : (
                      <Clock className="w-4 h-4 text-sky-500 shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div
                        className={`text-sm font-semibold ${
                          isCompleted ? 'line-through text-slate-500' : 'text-slate-950'
                        }`}
                      >
                        {rem.title}
                      </div>
                      <div className="text-[11px] text-slate-600 mt-0.5 flex flex-wrap items-center gap-2">
                        <span>
                          Due: {dueDate.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
                        </span>
                        {rem.repeat && rem.repeat !== 'none' && (
                          <span className="font-mono text-sky-600">({rem.repeat})</span>
                        )}
                        {rem.macAction?.appName && (
                          <span className="font-mono text-emerald-600">
                            · Auto-launch {rem.macAction.appName}
                          </span>
                        )}
                        {rem.notes && <span>· {rem.notes}</span>}
                      </div>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-slate-500">{rem.status}</span>
                    {rem.status !== 'completed' && (
                      <button
                        type="button"
                        onClick={() => onUpdateReminderStatus(rem.id, 'completed')}
                        className="glass-control px-3 py-1 rounded-full text-xs font-medium text-emerald-700"
                      >
                        Done
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => onDeleteReminder(rem.id)}
                      className="p-1.5 rounded-full text-slate-500 hover:text-rose-600"
                      aria-label="Delete reminder"
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              );
            })
          )}
        </div>
      </div>
    );
  }

  // Multi-Step Workflows mode
  return (
    <div className="space-y-5">
      <div className="glass-surface rounded-2xl p-5 space-y-4">
        <div className="flex items-center gap-2">
          <Workflow className="w-4 h-4 text-sky-600" />
          <div>
            <h2 className="text-sm font-semibold text-slate-950">
              Multi-Step Personal Automation Workflows
            </h2>
            <p className="text-xs text-slate-600">
              Chain real Mac app launches, live web research, video discovery, and reminders with per-step verification and honest error recovery.
            </p>
          </div>
        </div>

        <form onSubmit={handleAddWorkflow} className="space-y-3">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <input
              type="text"
              value={wfName}
              onChange={(e) => setWfName(e.target.value)}
              disabled={halted}
              placeholder="Workflow name (e.g., Morning Tech Routine)"
              className="glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={wfDesc}
              onChange={(e) => setWfDesc(e.target.value)}
              disabled={halted}
              placeholder="Short description"
              className="glass-input rounded-xl px-3.5 py-2 text-xs text-slate-900 focus:outline-none"
            />
          </div>
          <div className="grid grid-cols-1 md:grid-cols-4 gap-2.5">
            <input
              type="text"
              value={wfApp}
              onChange={(e) => setWfApp(e.target.value)}
              disabled={halted}
              placeholder="Step: Open Mac App (e.g. Mail)"
              className="glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={wfResearch}
              onChange={(e) => setWfResearch(e.target.value)}
              disabled={halted}
              placeholder="Step: Live Research query"
              className="glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={wfVideo}
              onChange={(e) => setWfVideo(e.target.value)}
              disabled={halted}
              placeholder="Step: Video Search query"
              className="glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
            <input
              type="text"
              value={wfReminder}
              onChange={(e) => setWfReminder(e.target.value)}
              disabled={halted}
              placeholder="Step: Reminder (+30m)"
              className="glass-input rounded-xl px-3 py-2 text-xs text-slate-900 focus:outline-none"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={
                halted ||
                !wfName.trim() ||
                (!wfApp.trim() && !wfResearch.trim() && !wfVideo.trim() && !wfReminder.trim())
              }
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45"
            >
              <Plus className="w-3.5 h-3.5" />
              <span>Create Workflow</span>
            </button>
          </div>
        </form>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        {workflows.map((wf) => {
          const isRunning = runningWorkflowId === wf.id;
          return (
            <div key={wf.id} className="glass-surface rounded-2xl p-5 space-y-3 flex flex-col justify-between">
              <div className="space-y-2.5">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <h3 className="text-sm font-semibold text-slate-950">{wf.name}</h3>
                    <p className="text-xs text-slate-600 mt-0.5">{wf.description}</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => onDeleteWorkflow(wf.id)}
                    className="p-1 text-slate-500 hover:text-rose-600"
                    aria-label="Delete workflow"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>

                <ol className="space-y-1.5 text-xs text-slate-700">
                  {wf.steps.map((step, idx) => (
                    <li
                      key={step.id}
                      className="glass-control rounded-xl px-3 py-1.5 flex items-center justify-between gap-2"
                    >
                      <span className="truncate">
                        {idx + 1}. {step.label}
                      </span>
                      <span className="text-[10px] font-mono text-slate-500 shrink-0">
                        {step.kind}
                      </span>
                    </li>
                  ))}
                </ol>

                {wf.lastReport && (
                  <div
                    className={`rounded-xl px-3 py-2 text-[11px] flex items-start gap-2 ${
                      wf.lastOutcome === 'success'
                        ? 'bg-emerald-500/10 border border-emerald-500/25 text-emerald-800'
                        : 'bg-amber-500/10 border border-amber-500/30 text-amber-900'
                    }`}
                  >
                    {wf.lastOutcome === 'success' ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-emerald-600 shrink-0 mt-0.5" />
                    ) : (
                      <AlertTriangle className="w-3.5 h-3.5 text-amber-600 shrink-0 mt-0.5" />
                    )}
                    <span>{wf.lastReport}</span>
                  </div>
                )}
              </div>

              <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/10">
                <span className="text-[11px] text-slate-500">
                  {!macOnline && wf.steps.some((s) => s.kind === 'mac_action')
                    ? 'Mac Bridge offline (Mac steps will report failure honestly)'
                    : `${wf.steps.length} automated step(s)`}
                </span>
                <button
                  type="button"
                  disabled={halted || Boolean(runningWorkflowId)}
                  onClick={() => void onRunWorkflow(wf)}
                  className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-45"
                >
                  {isRunning ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : wf.lastOutcome === 'failed' || wf.lastOutcome === 'partial' ? (
                    <RefreshCw className="w-3.5 h-3.5" />
                  ) : (
                    <Play className="w-3.5 h-3.5" />
                  )}
                  <span>
                    {isRunning
                      ? 'Running...'
                      : wf.lastOutcome === 'failed' || wf.lastOutcome === 'partial'
                        ? 'Retry Workflow'
                        : 'Run Workflow'}
                  </span>
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
