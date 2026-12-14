import { useState, type FormEvent } from 'react';
import {
  Archive,
  CheckCircle2,
  Loader2,
  MessageSquare,
  Pause,
  Play,
  Plus,
  Rocket,
  Sparkles,
  Trash2,
} from 'lucide-react';
import type {
  MemoryRecord,
  ProjectAccent,
  ProjectRecord,
  ProjectStatus,
  TaskRecord,
} from '../../types/aether';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface ProjectsSectionProps {
  projects: ProjectRecord[];
  tasks: TaskRecord[];
  memories: MemoryRecord[];
  halted: boolean;
  buildingProject: boolean;
  buildReport: string | null;
  buildError: string | null;
  onCreateProject: (input: { name: string; summary: string; accent: ProjectAccent }) => Promise<void>;
  onAutonomousBuildProject: (input: { name: string; brief: string; projectId?: string }) => Promise<void>;
  onUpdateProjectStatus: (projectId: string, status: ProjectStatus) => Promise<void>;
  onDeleteProject: (projectId: string) => Promise<void>;
  onOpenProjectInChat: (projectId: string) => Promise<void>;
  onOpenStudio: () => void;
}

const ACCENT_LINE: Record<ProjectAccent, string> = {
  cyan: 'text-sky-700',
  violet: 'text-violet-700',
  emerald: 'text-emerald-700',
  amber: 'text-amber-700',
};

export function ProjectsSection({
  projects,
  tasks,
  memories,
  halted,
  buildingProject,
  buildReport,
  buildError,
  onCreateProject,
  onAutonomousBuildProject,
  onUpdateProjectStatus,
  onDeleteProject,
  onOpenProjectInChat,
  onOpenStudio,
}: ProjectsSectionProps) {
  const [name, setName] = useState('');
  const [summary, setSummary] = useState('');
  const [accent, setAccent] = useState<ProjectAccent>('cyan');
  const [archiveTarget, setArchiveTarget] = useState<ProjectRecord | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<ProjectRecord | null>(null);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!name.trim()) return;
    await onCreateProject({ name: name.trim(), summary: summary.trim(), accent });
    setName('');
    setSummary('');
  };

  const handleBuildNow = async () => {
    if (!name.trim() || buildingProject || halted) return;
    const brief = summary.trim() || `Design and build ${name.trim()} with interactive web UI, architecture diagram, and launch presentation.`;
    await onAutonomousBuildProject({ name: name.trim(), brief });
    setName('');
    setSummary('');
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div>
        <h1 className="text-2xl font-semibold text-slate-900">Projects & Autonomous Project Mode</h1>
        <p className="text-sm text-slate-600 mt-1">
          Create scoped workspaces or trigger <strong>Aether, Build This</strong> to automatically
          decompose tasks and generate a live website prototype, visual architecture blueprint, and
          pitch deck directly in Studio.
        </p>
      </div>

      <form
        onSubmit={handleSubmit}
        className="glass-surface rounded-2xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-4">
            <label htmlFor="proj-name" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Name
            </label>
            <input
              id="proj-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={buildingProject}
              placeholder="e.g., NovaFit AI Coach"
              className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-6">
            <label htmlFor="proj-summary" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Brief / Deliverables
            </label>
            <input
              id="proj-summary"
              type="text"
              value={summary}
              onChange={(e) => setSummary(e.target.value)}
              disabled={buildingProject}
              placeholder="Describe what AETHER should plan and build (goals, audience, key features)"
              className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-2">
            <label htmlFor="proj-accent" className="block text-xs font-medium text-slate-700 mb-1.5">
              Marker
            </label>
            <select
              id="proj-accent"
              value={accent}
              onChange={(e) => setAccent(e.target.value as ProjectAccent)}
              disabled={buildingProject}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="cyan">Cyan</option>
              <option value="violet">Violet</option>
              <option value="emerald">Emerald</option>
              <option value="amber">Amber</option>
            </select>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            disabled={!name.trim() || buildingProject || halted}
            onClick={() => void handleBuildNow()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-sky-600 hover:bg-sky-700 disabled:opacity-40 text-white font-semibold text-sm transition-colors shadow-[0_6px_18px_rgba(2,132,199,0.24)]"
          >
            {buildingProject ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <Rocket className="w-4 h-4" />
            )}
            <span>{buildingProject ? 'AETHER Building Project...' : 'Aether, Build This'}</span>
          </button>

          <button
            type="submit"
            disabled={!name.trim() || buildingProject}
            className="glass-control inline-flex items-center gap-2 px-5 py-2 rounded-full disabled:opacity-40 text-slate-900 font-semibold text-sm transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Create Empty Workspace</span>
          </button>
        </div>
      </form>

      {buildError && (
        <div className="border border-rose-500/35 bg-rose-500/12 rounded-xl p-4 text-xs text-rose-900">
          {buildError}
        </div>
      )}

      {buildingProject && (
        <div className="glass-surface rounded-2xl p-6 flex items-center gap-4">
          <Loader2 className="w-5 h-5 animate-spin text-sky-600 shrink-0" />
          <div>
            <div className="text-sm font-semibold text-slate-900">
              Running Autonomous Project Mode...
            </div>
            <p className="text-xs text-slate-600 mt-0.5">
              Decomposing tasks into your Tasks queue and building a live interactive website prototype,
              vector architecture blueprint, and presentation deck in parallel.
            </p>
          </div>
        </div>
      )}

      {buildReport && !buildingProject && (
        <div className="border border-emerald-500/35 bg-emerald-500/12 rounded-2xl p-5 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-sm font-semibold text-emerald-950">
              <CheckCircle2 className="w-4 h-4 text-emerald-700" />
              <span>Autonomous Build Execution Report</span>
            </div>
            <button
              type="button"
              onClick={onOpenStudio}
              className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 text-white text-xs font-semibold hover:bg-slate-800"
            >
              <Sparkles className="w-3.5 h-3.5" />
              <span>View Built Deliverables in Studio</span>
            </button>
          </div>
          <pre className="text-xs text-emerald-950 whitespace-pre-wrap font-sans leading-relaxed">
            {buildReport}
          </pre>
        </div>
      )}

      {projects.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-800">No projects created yet</div>
          <p className="text-xs text-slate-500">
            Enter a project idea above and click “Aether, Build This” to plan tasks and generate
            live visual deliverables automatically.
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {projects.map((project) => {
            const linkedTasks = tasks.filter((t) => t.projectId === project.id);
            const linkedMems = memories.filter((m) => m.projectId === project.id);
            const archived = project.status === 'archived';

            return (
              <article
                key={project.id}
                className="glass-surface rounded-2xl p-5 flex flex-col justify-between gap-4"
              >
                <div className="space-y-2">
                  <div className="flex items-start justify-between gap-3">
                    <h2 className="text-base font-semibold text-slate-900">{project.name}</h2>
                    <span className={`text-xs font-mono font-semibold ${ACCENT_LINE[project.accent]}`}>
                      {project.status}
                    </span>
                  </div>
                  <p className="text-xs text-slate-600 leading-relaxed">
                    {project.summary || 'No summary documented.'}
                  </p>
                  <div className="text-xs text-slate-500 font-mono tabular-nums pt-1">
                    {linkedTasks.length} task(s) · {linkedMems.length} memory record(s)
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-3 border-t border-slate-900/[0.08]">
                  <div className="flex items-center gap-3">
                    <button
                      type="button"
                      disabled={archived}
                      onClick={() => void onOpenProjectInChat(project.id)}
                      className="inline-flex items-center gap-1.5 text-xs font-semibold text-sky-700 hover:text-sky-950 disabled:opacity-40"
                    >
                      <MessageSquare className="w-3.5 h-3.5" />
                      <span>Chat</span>
                    </button>

                    {!archived && (
                      <button
                        type="button"
                        disabled={buildingProject || halted}
                        onClick={() =>
                          void onAutonomousBuildProject({
                            name: project.name,
                            brief:
                              project.summary ||
                              `Build live web prototype, architecture diagram, and launch deck for ${project.name}.`,
                            projectId: project.id,
                          })
                        }
                        className="inline-flex items-center gap-1 text-xs font-semibold text-violet-700 hover:text-violet-950 disabled:opacity-40"
                      >
                        <Rocket className="w-3.5 h-3.5" />
                        <span>Build with AETHER</span>
                      </button>
                    )}
                  </div>

                  <div className="flex items-center gap-2">
                    {!archived && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateProjectStatus(
                            project.id,
                            project.status === 'active' ? 'paused' : 'active',
                          )
                        }
                        className="glass-control inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs text-slate-700 hover:text-slate-950"
                      >
                        {project.status === 'active' ? (
                          <>
                            <Pause className="w-3 h-3" />
                            <span>Pause</span>
                          </>
                        ) : (
                          <>
                            <Play className="w-3 h-3" />
                            <span>Activate</span>
                          </>
                        )}
                      </button>
                    )}
                    {!archived && (
                      <button
                        type="button"
                        onClick={() => setArchiveTarget(project)}
                        className="glass-control inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs text-slate-700 hover:text-amber-800"
                      >
                        <Archive className="w-3 h-3" />
                        <span>Archive</span>
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(project)}
                      className="p-1.5 text-slate-500 hover:text-rose-600"
                      aria-label={`Delete project ${project.name}`}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={archiveTarget !== null}
        title="Archive Project"
        description={`Archiving “${archiveTarget?.name ?? ''}” locks it as read-only per Firestore terminal-state rules. Continue?`}
        confirmLabel="Archive Project"
        tone="warning"
        onCancel={() => setArchiveTarget(null)}
        onConfirm={() => {
          if (archiveTarget) {
            void onUpdateProjectStatus(archiveTarget.id, 'archived');
          }
          setArchiveTarget(null);
        }}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Project"
        description={`Permanently delete “${deleteTarget?.name ?? ''}”? Linked tasks and memories remain in your workspace.`}
        confirmLabel="Delete Project"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteProject(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
