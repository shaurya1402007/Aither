import { useEffect, useState, type FormEvent } from 'react';
import {
  BellRing,
  BookmarkPlus,
  Check,
  CheckCircle2,
  Circle,
  Copy,
  ListChecks,
  Loader2,
  Play,
  Plus,
  ShieldAlert,
  Sparkles,
  Trash2,
  Workflow,
} from 'lucide-react';
import type {
  AgentId,
  AutomationWorkflowRecord,
  MacActionPayload,
  ProjectRecord,
  ReminderRecord,
  TaskPriority,
  TaskRecord,
  TaskStatus,
  TaskStep,
} from '../../types/aether';
import { ConfirmDialog } from '../common/ConfirmDialog';
import { PersonalAutomationPanel } from './PersonalAutomationPanel';

interface TasksSectionProps {
  tasks: TaskRecord[];
  projects: ProjectRecord[];
  reminders: ReminderRecord[];
  workflows: AutomationWorkflowRecord[];
  macOnline: boolean;
  runningWorkflowId: string | null;
  initialTab?: 'tasks' | 'reminders' | 'workflows';
  halted: boolean;
  planning: boolean;
  planError: string | null;
  executingStepKey: string | null;
  stepError: string | null;
  onCreateManualTask: (input: {
    title: string;
    description: string;
    projectId: string;
    priority: TaskPriority;
    assignedAgent: AgentId;
  }) => Promise<void>;
  onGeneratePlannedTask: (input: {
    goal: string;
    description: string;
    projectId: string;
  }) => Promise<void>;
  onExecuteTaskStep: (task: TaskRecord, step: TaskStep) => Promise<void>;
  onSaveDeliverableToVault: (
    title: string,
    content: string,
    projectId: string,
  ) => Promise<void>;
  onUpdateTask: (
    task: TaskRecord,
    patch: { status: TaskStatus; steps: TaskStep[]; verificationSummary: string },
  ) => Promise<void>;
  onDeleteTask: (taskId: string) => Promise<void>;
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

type TaskFilter = 'all' | 'active' | 'awaiting_approval' | 'completed';
type TasksViewTab = 'tasks' | 'reminders' | 'workflows';

export function TasksSection({
  tasks,
  projects,
  reminders,
  workflows,
  macOnline,
  runningWorkflowId,
  initialTab = 'tasks',
  halted,
  planning,
  planError,
  executingStepKey,
  stepError,
  onCreateManualTask,
  onGeneratePlannedTask,
  onExecuteTaskStep,
  onSaveDeliverableToVault,
  onUpdateTask,
  onDeleteTask,
  onCreateReminder,
  onUpdateReminderStatus,
  onDeleteReminder,
  onRunWorkflow,
  onCreateWorkflow,
  onDeleteWorkflow,
}: TasksSectionProps) {
  const [activeTab, setActiveTab] = useState<TasksViewTab>(initialTab);
  const [filter, setFilter] = useState<TaskFilter>('all');
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [projectId, setProjectId] = useState('');
  const [priority, setPriority] = useState<TaskPriority>('medium');
  const [deleteTarget, setDeleteTarget] = useState<TaskRecord | null>(null);
  const [approvalStepTarget, setApprovalStepTarget] = useState<{ task: TaskRecord; stepId: string } | null>(null);
  const [copiedStepKey, setCopiedStepKey] = useState<string | null>(null);
  const [savedStepKey, setSavedStepKey] = useState<string | null>(null);

  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  const activeReminderCount = reminders.filter((r) => r.status !== 'completed').length;

  const filteredTasks = tasks.filter((t) => {
    if (filter === 'active') return t.status !== 'completed' && t.status !== 'halted';
    if (filter === 'awaiting_approval') return t.status === 'awaiting_approval';
    if (filter === 'completed') return t.status === 'completed';
    return true;
  });

  const handleManualCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim()) return;
    await onCreateManualTask({
      title: title.trim(),
      description: description.trim(),
      projectId,
      priority,
      assignedAgent: 'planner',
    });
    setTitle('');
    setDescription('');
  };

  const handlePlanWithAether = async () => {
    if (!title.trim() || halted || planning) return;
    await onGeneratePlannedTask({
      goal: title.trim(),
      description: description.trim(),
      projectId,
    });
    setTitle('');
    setDescription('');
  };

  const toggleStep = async (task: TaskRecord, step: TaskStep) => {
    if (task.status === 'completed') return;
    if (step.requiresApproval && !step.approved) {
      setApprovalStepTarget({ task, stepId: step.id });
      return;
    }

    const updatedSteps: TaskStep[] = task.steps.map((s) =>
      s.id === step.id
        ? {
            ...s,
            status: s.status === 'verified' ? 'pending' : 'verified',
          }
        : s,
    );

    const hasPendingApproval = updatedSteps.some((s) => s.requiresApproval && !s.approved);
    const allVerified = updatedSteps.length > 0 && updatedSteps.every((s) => s.status === 'verified');
    const nextStatus: TaskStatus = allVerified
      ? 'completed'
      : hasPendingApproval
        ? 'awaiting_approval'
        : 'running';

    await onUpdateTask(task, {
      status: nextStatus,
      steps: updatedSteps,
      verificationSummary: allVerified
        ? `All ${updatedSteps.length} planned step(s) verified by operator.`
        : task.verificationSummary,
    });
  };

  const confirmApproveStep = async () => {
    if (!approvalStepTarget) return;
    const { task, stepId } = approvalStepTarget;
    const updatedSteps: TaskStep[] = task.steps.map((s) =>
      s.id === stepId
        ? { ...s, approved: true, status: 'pending', verificationNote: 'Explicitly approved by user — ready to run or verify.' }
        : s,
    );
    const stillNeedsApproval = updatedSteps.some((s) => s.requiresApproval && !s.approved);
    const allVerified = updatedSteps.every((s) => s.status === 'verified');
    const nextStatus: TaskStatus = allVerified
      ? 'completed'
      : stillNeedsApproval
        ? 'awaiting_approval'
        : 'running';

    setApprovalStepTarget(null);
    await onUpdateTask(task, {
      status: nextStatus,
      steps: updatedSteps,
      verificationSummary: allVerified
        ? 'All steps approved and verified.'
        : 'Consequential step approved by operator.',
    });
  };

  const handleCopyOutput = async (key: string, output: string) => {
    try {
      await navigator.clipboard.writeText(output);
      setCopiedStepKey(key);
      setTimeout(() => setCopiedStepKey(null), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleSaveOutput = async (
    key: string,
    taskTitle: string,
    stepTitle: string,
    output: string,
    taskProjectId: string,
  ) => {
    await onSaveDeliverableToVault(`${taskTitle} — ${stepTitle}`, output, taskProjectId);
    setSavedStepKey(key);
    setTimeout(() => setSavedStepKey(null), 2200);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">
            Tasks, Reminders &amp; Personal Automation
          </h1>
          <p className="text-sm text-slate-600 mt-1">
            Decompose objectives with AETHER Planner, schedule voice reminders with alerts, and run multi-step workflows with honest step verification.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 glass-control rounded-full">
          <button
            type="button"
            onClick={() => setActiveTab('tasks')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
              activeTab === 'tasks'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <ListChecks className="w-3.5 h-3.5" />
            <span>Tasks &amp; Plans</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('reminders')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
              activeTab === 'reminders'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <BellRing className="w-3.5 h-3.5" />
            <span>Reminders ({activeReminderCount})</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('workflows')}
            className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
              activeTab === 'workflows'
                ? 'bg-slate-900 text-white shadow-sm'
                : 'text-slate-600 hover:text-slate-950'
            }`}
          >
            <Workflow className="w-3.5 h-3.5" />
            <span>Workflows ({workflows.length})</span>
          </button>
        </div>
      </div>

      {activeTab !== 'tasks' ? (
        <PersonalAutomationPanel
          mode={activeTab}
          reminders={reminders}
          workflows={workflows}
          macOnline={macOnline}
          halted={halted}
          runningWorkflowId={runningWorkflowId}
          onCreateReminder={onCreateReminder}
          onUpdateReminderStatus={onUpdateReminderStatus}
          onDeleteReminder={onDeleteReminder}
          onRunWorkflow={onRunWorkflow}
          onCreateWorkflow={onCreateWorkflow}
          onDeleteWorkflow={onDeleteWorkflow}
        />
      ) : (
        <>
          <div className="flex justify-end">
            <div className="flex items-center gap-1 p-1 glass-control rounded-full">
              {(
                [
                  ['all', 'All'],
                  ['active', 'Active'],
                  ['awaiting_approval', 'Needs Approval'],
                  ['completed', 'Completed'],
                ] as Array<[TaskFilter, string]>
              ).map(([id, label]) => (
                <button
                  key={id}
                  type="button"
                  onClick={() => setFilter(id)}
                  className={`px-3.5 py-1.5 text-xs font-medium rounded-full transition-colors whitespace-nowrap ${
                    filter === id
                      ? 'bg-slate-900 text-white shadow-sm'
                      : 'text-slate-600 hover:text-slate-950'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
          </div>

      {/* Create / Generate Plan Form */}
      <form
        onSubmit={handleManualCreate}
        className="glass-surface rounded-2xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-6">
            <label htmlFor="task-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Task Goal or Title
            </label>
            <input
              id="task-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Research Q2 competitor pricing and draft launch brief"
              className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="task-project" className="block text-xs font-medium text-slate-700 mb-1.5">
              Project Scope
            </label>
            <select
              id="task-project"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="">Workspace-level</option>
              {projects
                .filter((p) => p.status !== 'archived')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="task-priority" className="block text-xs font-medium text-slate-700 mb-1.5">
              Priority
            </label>
            <select
              id="task-priority"
              value={priority}
              onChange={(e) => setPriority(e.target.value as TaskPriority)}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="task-desc" className="block text-xs font-medium text-slate-700 mb-1.5">
            Constraints or Context (optional)
          </label>
          <textarea
            id="task-desc"
            rows={2}
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            placeholder="Add acceptance criteria, deadlines, or tools that must not be touched..."
            className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        {(planError || stepError) && (
          <div className="text-xs text-rose-800 bg-rose-500/12 border border-rose-500/30 rounded-xl px-3.5 py-2.5">
            {stepError ?? planError}
          </div>
        )}

        <div className="flex flex-wrap items-center gap-3">
          <button
            type="button"
            disabled={!title.trim() || planning || halted}
            onClick={() => void handlePlanWithAether()}
            className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold text-sm transition-colors"
          >
            {planning ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
            <span>{planning ? 'Generating Plan...' : 'Generate Plan with AETHER'}</span>
          </button>

          <button
            type="submit"
            disabled={!title.trim()}
            className="glass-control inline-flex items-center gap-2 px-4 py-2 rounded-full disabled:opacity-40 text-slate-800 hover:text-slate-950 text-sm font-medium transition-colors"
          >
            <Plus className="w-4 h-4" />
            <span>Add Manual Task</span>
          </button>
        </div>
      </form>

      {/* Task List */}
      {filteredTasks.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-800">No tasks in this view</div>
          <p className="text-xs text-slate-500 max-w-md mx-auto">
            Enter a goal above and choose “Generate Plan with AETHER” to create a structured
            multi-step workflow you can execute directly on the server.
          </p>
        </div>
      ) : (
        <div className="space-y-4">
          {filteredTasks.map((task) => {
            const project = projects.find((p) => p.id === task.projectId);
            const verifiedCount = task.steps.filter((s) => s.status === 'verified').length;
            const isCompleted = task.status === 'completed';

            return (
              <article
                key={task.id}
                className="glass-surface rounded-2xl p-5 space-y-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-4">
                  <div className="space-y-1 min-w-0">
                    <h2 className="text-base font-semibold text-slate-900">{task.title}</h2>
                    <div className="text-xs text-slate-500 flex flex-wrap items-center gap-2">
                      <span
                        className={
                          isCompleted
                            ? 'text-emerald-700 font-semibold'
                            : task.status === 'awaiting_approval'
                              ? 'text-amber-700 font-semibold'
                              : 'text-sky-700 font-semibold'
                        }
                      >
                        {task.status.replace('_', ' ')}
                      </span>
                      <span aria-hidden="true">·</span>
                      <span>{task.priority} priority</span>
                      <span aria-hidden="true">·</span>
                      <span className="font-mono">{task.assignedAgent}</span>
                      {project && (
                        <>
                          <span aria-hidden="true">·</span>
                          <span className="text-slate-700 font-medium">{project.name}</span>
                        </>
                      )}
                      <span aria-hidden="true">·</span>
                      <span className="font-mono tabular-nums">
                        {verifiedCount}/{task.steps.length} verified
                      </span>
                    </div>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    {!isCompleted && task.steps.length === 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          void onUpdateTask(task, {
                            status: 'completed',
                            steps: task.steps,
                            verificationSummary: 'Marked completed by operator.',
                          })
                        }
                        className="px-3 py-1.5 rounded-full border border-emerald-600/30 bg-emerald-500/12 hover:bg-emerald-500/20 text-xs font-medium text-emerald-800 transition-colors"
                      >
                        Mark Complete
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setDeleteTarget(task)}
                      className="p-2 rounded-full text-slate-500 hover:text-rose-600 hover:bg-white/75 transition-colors"
                      aria-label={`Delete task ${task.title}`}
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {task.description && (
                  <p className="text-xs text-slate-600 leading-relaxed">{task.description}</p>
                )}

                {task.steps.length > 0 && (
                  <div className="border-t border-slate-900/[0.08] pt-3 divide-y divide-slate-900/[0.07]">
                    {task.steps.map((step, idx) => {
                      const stepKey = `${task.id}:${step.id}`;
                      const needsApproval = step.requiresApproval && !step.approved;
                      const done = step.status === 'verified';
                      const isExecuting = executingStepKey === stepKey;
                      const isAnyExecuting = executingStepKey !== null;

                      return (
                        <div key={step.id} className="py-3 space-y-2.5">
                          <div className="flex items-start justify-between gap-3">
                            <button
                              type="button"
                              disabled={isCompleted || isExecuting}
                              onClick={() => void toggleStep(task, step)}
                              className="flex items-start gap-3 text-left flex-1 min-w-0 disabled:cursor-default"
                            >
                              {done ? (
                                <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0 mt-0.5" />
                              ) : needsApproval ? (
                                <ShieldAlert className="w-4 h-4 text-amber-600 shrink-0 mt-0.5" />
                              ) : (
                                <Circle className="w-4 h-4 text-slate-400 shrink-0 mt-0.5" />
                              )}
                              <div className="min-w-0">
                                <div
                                  className={`text-sm ${
                                    done ? 'text-slate-500 line-through' : 'text-slate-900 font-medium'
                                  }`}
                                >
                                  <span className="font-mono text-xs text-slate-500 mr-2">
                                    {String(idx + 1).padStart(2, '0')}.
                                  </span>
                                  {step.title}
                                </div>
                                {step.detail && (
                                  <p className="text-xs text-slate-600 mt-0.5 leading-relaxed">
                                    {step.detail}
                                  </p>
                                )}
                                {step.verificationNote && (
                                  <p className="text-[11px] font-mono text-sky-800 mt-1">
                                    {step.verificationNote}
                                  </p>
                                )}
                              </div>
                            </button>

                            <div className="flex items-center gap-2 shrink-0">
                              {needsApproval && !isCompleted ? (
                                <button
                                  type="button"
                                  onClick={() => setApprovalStepTarget({ task, stepId: step.id })}
                                  className="px-3 py-1.5 rounded-full border border-amber-600/30 bg-amber-500/15 hover:bg-amber-500/25 text-xs font-medium text-amber-900 whitespace-nowrap"
                                >
                                  Approve Step
                                </button>
                              ) : (
                                !isCompleted && (
                                  <button
                                    type="button"
                                    disabled={halted || isAnyExecuting}
                                    onClick={() => void onExecuteTaskStep(task, step)}
                                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-45 text-white text-xs font-semibold transition-colors whitespace-nowrap"
                                  >
                                    {isExecuting ? (
                                      <Loader2 className="w-3.5 h-3.5 animate-spin" />
                                    ) : (
                                      <Play className="w-3 h-3" />
                                    )}
                                    <span>
                                      {isExecuting
                                        ? 'Running...'
                                        : step.output
                                          ? 'Re-run Step'
                                          : 'Run with AETHER'}
                                    </span>
                                  </button>
                                )
                              )}
                            </div>
                          </div>

                          {/* Verified Step Deliverable Output */}
                          {step.output && (
                            <div className="ml-7 rounded-2xl bg-white/55 border border-white/80 p-3.5 space-y-2.5">
                              <div className="flex flex-wrap items-center justify-between gap-2 text-[11px]">
                                <span className="font-semibold text-sky-900">
                                  AETHER Autonomous Deliverable ({step.assignedAgent})
                                </span>
                                <div className="flex items-center gap-2">
                                  <button
                                    type="button"
                                    onClick={() => void handleCopyOutput(stepKey, step.output!)}
                                    className="inline-flex items-center gap-1 text-slate-700 hover:text-slate-950 font-medium"
                                  >
                                    {copiedStepKey === stepKey ? (
                                      <Check className="w-3 h-3 text-emerald-700" />
                                    ) : (
                                      <Copy className="w-3 h-3" />
                                    )}
                                    <span>{copiedStepKey === stepKey ? 'Copied' : 'Copy'}</span>
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() =>
                                      void handleSaveOutput(
                                        stepKey,
                                        task.title,
                                        step.title,
                                        step.output!,
                                        task.projectId,
                                      )
                                    }
                                    className="inline-flex items-center gap-1 text-sky-700 hover:text-sky-950 font-medium"
                                  >
                                    {savedStepKey === stepKey ? (
                                      <Check className="w-3 h-3 text-emerald-700" />
                                    ) : (
                                      <BookmarkPlus className="w-3 h-3" />
                                    )}
                                    <span>
                                      {savedStepKey === stepKey ? 'Saved to Vault' : 'Save to Vault'}
                                    </span>
                                  </button>
                                </div>
                              </div>
                              <div className="text-xs text-slate-800 whitespace-pre-wrap leading-relaxed max-h-72 overflow-y-auto">
                                {step.output}
                              </div>
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}

                {task.verificationSummary && (
                  <div className="text-xs text-slate-600 border-t border-slate-900/[0.08] pt-3">
                    <span className="text-slate-500 font-medium">Verification: </span>
                    {task.verificationSummary}
                  </div>
                )}
              </article>
            );
          })}
        </div>
      )}
        </>
      )}

      <ConfirmDialog
        open={approvalStepTarget !== null}
        title="Approve Consequential Step"
        description="This step was flagged as consequential. Approving unlocks it so you can run it with AETHER or verify it manually."
        confirmLabel="Approve Step"
        tone="warning"
        onCancel={() => setApprovalStepTarget(null)}
        onConfirm={() => void confirmApproveStep()}
      />

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Task"
        description={`Permanently delete “${deleteTarget?.title ?? ''}” from your task queue?`}
        confirmLabel="Delete Task"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteTask(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
