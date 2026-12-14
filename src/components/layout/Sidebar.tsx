import { useState } from 'react';
import {
  Activity,
  Bot,
  Brain,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  FolderKanban,
  Globe,
  Home,
  Laptop,
  LogOut,
  MessageSquare,
  Plug,
  Settings,
  Sparkles,
  X,
} from 'lucide-react';
import { motion } from 'motion/react';
import type {
  ActivityLogRecord,
  ChatThreadRecord,
  SectionId,
  TaskRecord,
} from '../../types/aether';

interface SidebarProps {
  activeSection: SectionId;
  onSelect: (section: SectionId) => void;
  userName: string;
  userEmail: string;
  taskPendingCount: number;
  memoryCount: number;
  macOnline?: boolean;
  macPendingCount?: number;
  geminiConfigured?: boolean;
  recentThreads?: ChatThreadRecord[];
  recentTasks?: TaskRecord[];
  recentLogs?: ActivityLogRecord[];
  onSelectThread?: (threadId: string) => void;
  visible: boolean;
  mobileOpen: boolean;
  onCloseMobile: () => void;
  onSignOut: () => void;
}

interface NavItem {
  id: SectionId;
  label: string;
  icon: typeof Home;
  group: 'Workspace' | 'Intelligence' | 'System';
}

const NAV_ITEMS: NavItem[] = [
  { id: 'home', label: 'Home', icon: Home, group: 'Workspace' },
  { id: 'mac', label: 'Mac Control', icon: Laptop, group: 'Workspace' },
  { id: 'studio', label: 'Studio', icon: Sparkles, group: 'Workspace' },
  { id: 'chat', label: 'Chat', icon: MessageSquare, group: 'Workspace' },
  { id: 'tasks', label: 'Tasks', icon: CheckSquare, group: 'Workspace' },
  { id: 'research', label: 'Research', icon: Globe, group: 'Workspace' },
  { id: 'projects', label: 'Projects', icon: FolderKanban, group: 'Workspace' },
  { id: 'memory', label: 'Memory', icon: Brain, group: 'Intelligence' },
  { id: 'agents', label: 'Agents', icon: Bot, group: 'Intelligence' },
  { id: 'integrations', label: 'Tools & APIs', icon: Plug, group: 'System' },
  { id: 'activity', label: 'Activity', icon: Activity, group: 'System' },
  { id: 'settings', label: 'Settings', icon: Settings, group: 'System' },
];

const GROUPS: Array<NavItem['group']> = ['Workspace', 'Intelligence', 'System'];

export function Sidebar({
  activeSection,
  onSelect,
  userName,
  userEmail,
  taskPendingCount,
  memoryCount,
  macOnline = false,
  macPendingCount = 0,
  geminiConfigured = true,
  recentThreads = [],
  recentTasks = [],
  recentLogs = [],
  onSelectThread,
  visible,
  mobileOpen,
  onCloseMobile,
  onSignOut,
}: SidebarProps) {
  const [drawerOpen, setDrawerOpen] = useState<'history' | 'tasks' | 'tools' | null>('history');

  const content = (
    <aside
      className="flex flex-col h-full w-64 glass-rail rounded-[28px] select-none overflow-hidden"
      aria-label="Primary navigation"
    >
      <div className="h-14 px-5 flex items-center justify-between border-b border-white/10 shrink-0">
        <button
          type="button"
          onClick={() => {
            onSelect('home');
            onCloseMobile();
          }}
          className="text-sm font-semibold tracking-[0.26em] aether-chrome-text hover:opacity-85 transition-opacity whitespace-nowrap shrink-0"
          style={{ fontFamily: 'var(--font-display)' }}
        >
          AETHER
        </button>
        <button
          type="button"
          onClick={onCloseMobile}
          className="lg:hidden p-1.5 -mr-1.5 text-slate-700 hover:text-slate-950 rounded-full hover:bg-white/45 transition-colors"
          aria-label="Close navigation menu"
        >
          <X className="w-4 h-4" />
        </button>
      </div>

      <nav className="flex-1 overflow-y-auto px-2.5 py-3 space-y-4">
        {GROUPS.map((group) => (
          <div key={group} className="space-y-0.5">
            <div className="px-3 pb-1 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600">
              {group}
            </div>
            {NAV_ITEMS.filter((item) => item.group === group).map((item) => {
              const Icon = item.icon;
              const active = activeSection === item.id;
              const count =
                item.id === 'tasks' && taskPendingCount > 0
                  ? taskPendingCount
                  : item.id === 'memory' && memoryCount > 0
                    ? memoryCount
                    : item.id === 'mac' && macPendingCount > 0
                      ? macPendingCount
                      : null;

              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => {
                    onSelect(item.id);
                    onCloseMobile();
                  }}
                  aria-current={active ? 'page' : undefined}
                  className={`relative w-full flex items-center justify-between px-3 py-2 rounded-2xl text-[13px] transition-colors whitespace-nowrap ${
                    active
                      ? 'text-white font-semibold'
                      : 'text-slate-700 hover:text-white hover:bg-white/[0.04]'
                  }`}
                >
                  {active && (
                    <motion.span
                      layoutId="aether-nav-active"
                      transition={{ type: 'spring', stiffness: 420, damping: 34 }}
                      className="absolute inset-0 rounded-2xl bg-gradient-to-r from-cyan-500/18 via-blue-500/12 to-violet-500/10 border border-cyan-400/30 shadow-[inset_0_1px_0_rgba(255,255,255,0.16)]"
                      aria-hidden="true"
                    />
                  )}
                  <span className="relative z-10 flex items-center gap-2.5 truncate">
                    <Icon
                      className={`w-4 h-4 shrink-0 ${active ? 'text-cyan-300' : 'text-slate-600'}`}
                    />
                    <span className="truncate">{item.label}</span>
                  </span>
                  {item.id === 'mac' && count === null && macOnline && (
                    <span
                      className="relative z-10 w-2 h-2 rounded-full bg-emerald-400 shrink-0"
                      title="Mac Connected"
                    />
                  )}
                  {count !== null && (
                    <span className="relative z-10 text-[11px] font-mono tabular-nums text-cyan-300 ml-2 shrink-0">
                      {count}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        ))}

        {/* Collapsible Live Context Panels: History, Tasks, Connected Tools & Activity */}
        <div className="pt-2 border-t border-white/10 space-y-1.5">
          {/* Conversation History */}
          <div>
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'history' ? null : 'history'))}
              className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600 hover:text-slate-800"
            >
              <span>Recent Chats</span>
              {drawerOpen === 'history' ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {drawerOpen === 'history' && (
              <div className="px-1.5 space-y-0.5">
                {recentThreads.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-slate-600">No conversations yet.</p>
                ) : (
                  recentThreads.slice(0, 4).map((t) => (
                    <button
                      key={t.id}
                      type="button"
                      onClick={() => {
                        onSelectThread?.(t.id);
                        onSelect('chat');
                        onCloseMobile();
                      }}
                      className="w-full text-left px-2.5 py-1.5 rounded-xl text-[11px] text-slate-700 hover:text-white hover:bg-white/[0.05] truncate transition-colors"
                    >
                      {t.title}
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Recent Tasks */}
          <div>
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'tasks' ? null : 'tasks'))}
              className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600 hover:text-slate-800"
            >
              <span>Active Tasks</span>
              {drawerOpen === 'tasks' ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {drawerOpen === 'tasks' && (
              <div className="px-1.5 space-y-0.5">
                {recentTasks.length === 0 ? (
                  <p className="px-2 py-1 text-[11px] text-slate-600">No tasks queued.</p>
                ) : (
                  recentTasks.slice(0, 3).map((task) => (
                    <button
                      key={task.id}
                      type="button"
                      onClick={() => {
                        onSelect('tasks');
                        onCloseMobile();
                      }}
                      className="w-full flex items-center justify-between gap-2 px-2.5 py-1.5 rounded-xl text-[11px] text-slate-700 hover:text-white hover:bg-white/[0.05] transition-colors"
                    >
                      <span className="truncate">{task.title}</span>
                      <span className="font-mono text-[9px] uppercase text-cyan-300/80 shrink-0">
                        {task.status.replace('_', ' ')}
                      </span>
                    </button>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Connected Tools & Latest System Activity */}
          <div>
            <button
              type="button"
              onClick={() => setDrawerOpen((d) => (d === 'tools' ? null : 'tools'))}
              className="w-full flex items-center justify-between px-3 py-1.5 text-[10px] font-semibold uppercase tracking-[0.16em] text-slate-600 hover:text-slate-800"
            >
              <span>Tools & Activity</span>
              {drawerOpen === 'tools' ? (
                <ChevronDown className="w-3 h-3" />
              ) : (
                <ChevronRight className="w-3 h-3" />
              )}
            </button>
            {drawerOpen === 'tools' && (
              <div className="px-2.5 py-1 space-y-1.5 text-[11px]">
                <div className="flex items-center justify-between text-slate-700">
                  <span>Mac Bridge</span>
                  <span className={macOnline ? 'text-emerald-400 font-mono text-[10px]' : 'text-zinc-500 font-mono text-[10px]'}>
                    {macOnline ? 'ONLINE' : 'OFFLINE'}
                  </span>
                </div>
                <div className="flex items-center justify-between text-slate-700">
                  <span>AI Engine</span>
                  <span className={geminiConfigured ? 'text-cyan-300 font-mono text-[10px]' : 'text-amber-400 font-mono text-[10px]'}>
                    {geminiConfigured ? 'READY' : 'UNSET'}
                  </span>
                </div>
                {recentLogs[0] && (
                  <button
                    type="button"
                    onClick={() => {
                      onSelect('activity');
                      onCloseMobile();
                    }}
                    className="w-full text-left pt-1 border-t border-white/10 text-[10px] text-slate-600 hover:text-slate-300 truncate"
                  >
                    Last: {recentLogs[0].action}
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      </nav>

      <div className="p-3.5 border-t border-white/10 shrink-0 bg-white/[0.02]">
        <div className="flex items-center justify-between gap-2">
          <div className="min-w-0">
            <div className="text-xs font-semibold text-white truncate">{userName}</div>
            <div className="text-[11px] text-slate-600 truncate">{userEmail}</div>
          </div>
          <button
            type="button"
            onClick={onSignOut}
            title="Sign out"
            aria-label="Sign out"
            className="p-2 rounded-full text-slate-600 hover:text-white hover:bg-white/[0.08] transition-colors shrink-0"
          >
            <LogOut className="w-3.5 h-3.5" />
          </button>
        </div>
      </div>
    </aside>
  );

  return (
    <>
      {visible && <div className="hidden lg:block h-full shrink-0">{content}</div>}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex p-3">
          <div
            className="fixed inset-0 bg-black/70"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative z-10 h-full">{content}</div>
        </div>
      )}
    </>
  );
}

