import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, OctagonX, Plus, Search, X } from 'lucide-react';
import { motion } from 'motion/react';
import type { MemoryRecord, ProjectRecord, SectionId, TaskRecord } from '../../types/aether';

interface CommandCentreProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (section: SectionId) => void;
  onQuickNewChat: () => void;
  onTriggerEmergencyStop: () => void;
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  memories: MemoryRecord[];
  halted: boolean;
}

interface CommandAction {
  id: string;
  label: string;
  subtitle: string;
  category: string;
  run: () => void;
}

export function CommandCentre({
  open,
  onClose,
  onNavigate,
  onQuickNewChat,
  onTriggerEmergencyStop,
  projects,
  tasks,
  memories,
  halted,
}: CommandCentreProps) {
  const [queryText, setQueryText] = useState('');
  const inputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (open) {
      setQueryText('');
      setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  const actions = useMemo<CommandAction[]>(() => {
    const base: CommandAction[] = [
      {
        id: 'act-new-chat',
        label: 'Start new conversation',
        subtitle: 'Open a fresh short-term context session in Chat',
        category: 'Action',
        run: () => {
          onQuickNewChat();
          onNavigate('chat');
          onClose();
        },
      },
      {
        id: 'act-stop',
        label: halted ? 'Resume AETHER operations' : 'Trigger Emergency Stop',
        subtitle: halted ? 'Clear halt lock and allow orchestration' : 'Abort active server runs immediately',
        category: 'Safety',
        run: () => {
          onTriggerEmergencyStop();
          onClose();
        },
      },
      ...(
        [
          ['home', 'Home', 'Operational overview and AETHER Core status'],
          ['mac', 'Mac Control', 'Open external Mac apps and reply in WhatsApp, Messages, Mail, and Slack'],
          ['studio', 'Visual Studio', 'Create and render live websites, SVG posters/charts, decks, and docs'],
          ['chat', 'Chat', 'Central conversational workspace and artifacts'],
          ['tasks', 'Tasks', 'Multi-step plans, approvals, and verification'],
          ['research', 'Research', 'Multi-provider live web research with verified citations'],
          ['projects', 'Projects', 'Manage workspaces & Autonomous Project Builder'],
          ['memory', 'Memory', 'Inspect, edit, and delete approved memories'],
          ['agents', 'Agents', 'Review specialist contracts and tool permissions'],
          ['integrations', 'Permissions & APIs', 'Manage device permissions, API health, and integrations'],
          ['activity', 'Activity', 'Audit append-only execution and safety log'],
          ['settings', 'Settings', 'Configure model, reasoning depth, and safety rules'],
        ] as Array<[SectionId, string, string]>
      ).map(([id, label, subtitle]) => ({
        id: `nav-${id}`,
        label: `Go to ${label}`,
        subtitle,
        category: 'Navigation',
        run: () => {
          onNavigate(id);
          onClose();
        },
      })),
    ];

    const dynamic: CommandAction[] = [
      ...projects.slice(0, 6).map((p) => ({
        id: `proj-${p.id}`,
        label: p.name,
        subtitle: `Project · ${p.status}`,
        category: 'Projects',
        run: () => {
          onNavigate('projects');
          onClose();
        },
      })),
      ...tasks.slice(0, 6).map((t) => ({
        id: `task-${t.id}`,
        label: t.title,
        subtitle: `Task · ${t.status.replace('_', ' ')} · ${t.priority}`,
        category: 'Tasks',
        run: () => {
          onNavigate('tasks');
          onClose();
        },
      })),
      ...memories.slice(0, 8).map((m) => ({
        id: `mem-${m.id}`,
        label: m.title,
        subtitle: `Memory · ${m.category}`,
        category: 'Memory',
        run: () => {
          onNavigate('memory');
          onClose();
        },
      })),
    ];

    const all = [...base, ...dynamic];
    const q = queryText.trim().toLowerCase();
    if (!q) return all.slice(0, 12);
    return all.filter(
      (item) =>
        item.label.toLowerCase().includes(q) ||
        item.subtitle.toLowerCase().includes(q) ||
        item.category.toLowerCase().includes(q),
    );
  }, [queryText, halted, projects, tasks, memories, onClose, onNavigate, onQuickNewChat, onTriggerEmergencyStop]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-start justify-center pt-[12vh] px-4 bg-slate-900/25 backdrop-blur-md"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label="AETHER Command Centre"
    >
      <motion.div
        initial={{ opacity: 0, scale: 0.97, y: -8 }}
        animate={{ opacity: 1, scale: 1, y: 0 }}
        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
        className="w-full max-w-xl glass-modal rounded-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 px-5 py-4 border-b border-slate-900/[0.08]">
          <Search className="w-4 h-4 text-slate-500 shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={queryText}
            onChange={(e) => setQueryText(e.target.value)}
            placeholder="Spotlight search across sections, tasks, memory, or commands..."
            className="flex-1 bg-transparent text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
          <button
            type="button"
            onClick={onClose}
            className="p-1.5 text-slate-500 hover:text-slate-950 rounded-lg hover:bg-slate-900/[0.06] transition-colors"
            aria-label="Close Command Centre"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="max-h-96 overflow-y-auto divide-y divide-slate-900/[0.06]">
          {actions.length === 0 ? (
            <div className="px-5 py-10 text-center text-sm text-slate-500">
              No matching commands or records for “{queryText}”.
            </div>
          ) : (
            actions.map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={item.run}
                className="w-full px-5 py-3 flex items-center justify-between gap-4 hover:bg-white/75 text-left transition-colors"
              >
                <div className="min-w-0">
                  <div className="text-sm text-slate-900 font-medium truncate flex items-center gap-2">
                    {item.id === 'act-stop' ? (
                      <OctagonX className="w-3.5 h-3.5 text-rose-600 shrink-0" />
                    ) : item.id === 'act-new-chat' ? (
                      <Plus className="w-3.5 h-3.5 text-sky-600 shrink-0" />
                    ) : null}
                    <span className="truncate">{item.label}</span>
                  </div>
                  <div className="text-xs text-slate-500 truncate mt-0.5">{item.subtitle}</div>
                </div>
                <div className="flex items-center gap-2 shrink-0 text-xs text-slate-500">
                  <span>{item.category}</span>
                  <ArrowRight className="w-3.5 h-3.5 text-slate-400" />
                </div>
              </button>
            ))
          )}
        </div>
      </motion.div>
    </div>
  );
}
