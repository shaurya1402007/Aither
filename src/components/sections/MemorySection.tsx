import { useMemo, useState, type FormEvent } from 'react';
import { Check, Edit3, Plus, Search, ShieldAlert, Trash2, X } from 'lucide-react';
import type {
  MemoryCategory,
  MemoryRecord,
  MemorySensitivity,
  ProjectRecord,
} from '../../types/aether';
import { ConfirmDialog } from '../common/ConfirmDialog';

interface MemorySectionProps {
  memories: MemoryRecord[];
  projects: ProjectRecord[];
  onCreateMemory: (input: {
    title: string;
    content: string;
    category: MemoryCategory;
    projectId: string;
    tags: string[];
    sensitivity: MemorySensitivity;
  }) => Promise<void>;
  onUpdateMemory: (
    memoryId: string,
    patch: {
      title: string;
      content: string;
      category: MemoryCategory;
      tags: string[];
      sensitivity: MemorySensitivity;
    },
  ) => Promise<void>;
  onDeleteMemory: (memoryId: string) => Promise<void>;
}

const SENSITIVE_HINT_RE = /(AIza[0-9A-Za-z\-_]{20,}|sk-[0-9A-Za-z]{20,}|password\s*[:=]|-----BEGIN)/i;

export function MemorySection({
  memories,
  projects,
  onCreateMemory,
  onUpdateMemory,
  onDeleteMemory,
}: MemorySectionProps) {
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | MemoryCategory>('all');

  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [category, setCategory] = useState<MemoryCategory>('preference');
  const [projectId, setProjectId] = useState('');
  const [tagsText, setTagsText] = useState('');
  const [sensitivity, setSensitivity] = useState<MemorySensitivity>('standard');

  const [editingId, setEditingId] = useState<string | null>(null);
  const [editTitle, setEditTitle] = useState('');
  const [editContent, setEditContent] = useState('');
  const [editCategory, setEditCategory] = useState<MemoryCategory>('note');
  const [editTags, setEditTags] = useState('');
  const [editSensitivity, setEditSensitivity] = useState<MemorySensitivity>('standard');
  const [deleteTarget, setDeleteTarget] = useState<MemoryRecord | null>(null);

  const looksSensitive = SENSITIVE_HINT_RE.test(`${title} ${content}`);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return memories.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (!q) return true;
      return (
        m.title.toLowerCase().includes(q) ||
        m.content.toLowerCase().includes(q) ||
        m.tags.some((t) => t.toLowerCase().includes(q))
      );
    });
  }, [memories, search, categoryFilter]);

  const handleCreate = async (e: FormEvent) => {
    e.preventDefault();
    if (!title.trim() || !content.trim()) return;
    const tags = tagsText
      .split(',')
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 10);
    await onCreateMemory({
      title: title.trim(),
      content: content.trim(),
      category,
      projectId,
      tags,
      sensitivity,
    });
    setTitle('');
    setContent('');
    setTagsText('');
    setSensitivity('standard');
  };

  const startEdit = (mem: MemoryRecord) => {
    setEditingId(mem.id);
    setEditTitle(mem.title);
    setEditContent(mem.content);
    setEditCategory(mem.category);
    setEditTags(mem.tags.join(', '));
    setEditSensitivity(mem.sensitivity);
  };

  const saveEdit = async (memoryId: string) => {
    if (!editTitle.trim() || !editContent.trim()) return;
    await onUpdateMemory(memoryId, {
      title: editTitle.trim(),
      content: editContent.trim(),
      category: editCategory,
      tags: editTags
        .split(',')
        .map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 10),
      sensitivity: editSensitivity,
    });
    setEditingId(null);
  };

  return (
    <div className="max-w-6xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">User-Controlled Memory Vault</h1>
          <p className="text-sm text-slate-600 mt-1">
            Every long-term memory stored by AETHER is explicitly user-approved, inspectable,
            editable, and deletable. Never store raw passwords or private API keys here.
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 glass-control rounded-full">
          {(['all', 'preference', 'project', 'note', 'decision'] as const).map((cat) => (
            <button
              key={cat}
              type="button"
              onClick={() => setCategoryFilter(cat)}
              className={`px-3.5 py-1.5 text-xs font-medium rounded-full capitalize transition-colors whitespace-nowrap ${
                categoryFilter === cat
                  ? 'bg-slate-900 text-white shadow-sm'
                  : 'text-slate-600 hover:text-slate-950'
              }`}
            >
              {cat}
            </button>
          ))}
        </div>
      </div>

      {/* Create Memory Form */}
      <form
        onSubmit={handleCreate}
        className="glass-surface rounded-2xl p-5 space-y-4"
      >
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-3">
          <div className="lg:col-span-5">
            <label htmlFor="mem-title" className="block text-xs font-medium text-slate-700 mb-1.5">
              Memory Title
            </label>
            <input
              id="mem-title"
              type="text"
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g., Communication style preference"
              className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div className="lg:col-span-3">
            <label htmlFor="mem-cat" className="block text-xs font-medium text-slate-700 mb-1.5">
              Category
            </label>
            <select
              id="mem-cat"
              value={category}
              onChange={(e) => setCategory(e.target.value as MemoryCategory)}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="preference">Preference</option>
              <option value="project">Project</option>
              <option value="note">Note</option>
              <option value="decision">Decision</option>
            </select>
          </div>
          <div className="lg:col-span-4">
            <label htmlFor="mem-proj" className="block text-xs font-medium text-slate-700 mb-1.5">
              Linked Project (optional)
            </label>
            <select
              id="mem-proj"
              value={projectId}
              onChange={(e) => setProjectId(e.target.value)}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="">Global workspace memory</option>
              {projects
                .filter((p) => p.status !== 'archived')
                .map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
            </select>
          </div>
        </div>

        <div>
          <label htmlFor="mem-content" className="block text-xs font-medium text-slate-700 mb-1.5">
            Memory Content
          </label>
          <textarea
            id="mem-content"
            rows={2}
            value={content}
            onChange={(e) => setContent(e.target.value)}
            placeholder="Describe the durable preference, decision, or reference note AETHER should remember when selected..."
            className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
          />
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div>
            <label htmlFor="mem-tags" className="block text-xs font-medium text-slate-700 mb-1.5">
              Tags (comma-separated)
            </label>
            <input
              id="mem-tags"
              type="text"
              value={tagsText}
              onChange={(e) => setTagsText(e.target.value)}
              placeholder="architecture, workflow, writing"
              className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
            />
          </div>
          <div>
            <label htmlFor="mem-sens" className="block text-xs font-medium text-slate-700 mb-1.5">
              Sensitivity Classification
            </label>
            <select
              id="mem-sens"
              value={sensitivity}
              onChange={(e) => setSensitivity(e.target.value as MemorySensitivity)}
              className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
            >
              <option value="standard">Standard (eligible for Chat context)</option>
              <option value="sensitive">Sensitive (excluded from default Chat injection)</option>
            </select>
          </div>
        </div>

        {looksSensitive && (
          <div className="border border-rose-500/35 bg-rose-500/12 rounded-xl px-3.5 py-2.5 flex items-start gap-2.5 text-xs text-rose-900">
            <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>
              This text appears to contain a credential, API key, or secret. Do not store secrets in
              long-term memory; keep credentials in server-side environment secrets.
            </span>
          </div>
        )}

        <button
          type="submit"
          disabled={!title.trim() || !content.trim() || looksSensitive}
          className="inline-flex items-center gap-2 px-5 py-2 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold text-sm transition-colors"
        >
          <Plus className="w-4 h-4" />
          <span>Save Approved Memory</span>
        </button>
      </form>

      {/* Search Bar */}
      <div className="relative">
        <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
        <input
          type="text"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder="Search memory titles, notes, or tags..."
          className="w-full glass-input rounded-full pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none"
        />
      </div>

      {/* Memory List */}
      {filtered.length === 0 ? (
        <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
          <div className="text-sm font-semibold text-slate-800">No matching memory records</div>
          <p className="text-xs text-slate-500">
            Add a durable preference or note above, or approve candidate memories proposed during
            conversations.
          </p>
        </div>
      ) : (
        <div className="divide-y divide-slate-900/[0.08] glass-surface rounded-2xl">
          {filtered.map((mem) => {
            const isEditing = editingId === mem.id;
            const proj = projects.find((p) => p.id === mem.projectId);

            return (
              <div key={mem.id} className="p-5 space-y-3">
                {isEditing ? (
                  <div className="space-y-3">
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <input
                        type="text"
                        value={editTitle}
                        onChange={(e) => setEditTitle(e.target.value)}
                        className="glass-input rounded-xl px-3 py-1.5 text-sm text-slate-900 focus:outline-none"
                      />
                      <div className="flex gap-2">
                        <select
                          value={editCategory}
                          onChange={(e) => setEditCategory(e.target.value as MemoryCategory)}
                          className="flex-1 glass-input rounded-xl px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="preference">Preference</option>
                          <option value="project">Project</option>
                          <option value="note">Note</option>
                          <option value="decision">Decision</option>
                        </select>
                        <select
                          value={editSensitivity}
                          onChange={(e) => setEditSensitivity(e.target.value as MemorySensitivity)}
                          className="flex-1 glass-input rounded-xl px-2.5 py-1.5 text-xs text-slate-900"
                        >
                          <option value="standard">Standard</option>
                          <option value="sensitive">Sensitive</option>
                        </select>
                      </div>
                    </div>
                    <textarea
                      rows={3}
                      value={editContent}
                      onChange={(e) => setEditContent(e.target.value)}
                      className="w-full glass-input rounded-xl px-3 py-2 text-sm text-slate-900 focus:outline-none"
                    />
                    <input
                      type="text"
                      value={editTags}
                      onChange={(e) => setEditTags(e.target.value)}
                      placeholder="Tags (comma-separated)"
                      className="w-full glass-input rounded-xl px-3 py-1.5 text-xs text-slate-900 focus:outline-none"
                    />
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => void saveEdit(mem.id)}
                        className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 text-white hover:bg-slate-800 text-xs font-semibold"
                      >
                        <Check className="w-3.5 h-3.5" />
                        Save Changes
                      </button>
                      <button
                        type="button"
                        onClick={() => setEditingId(null)}
                        className="glass-control inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full text-xs text-slate-700 hover:text-slate-950"
                      >
                        <X className="w-3.5 h-3.5" />
                        Cancel
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <div className="flex items-start justify-between gap-4">
                      <div className="space-y-1 min-w-0">
                        <h2 className="text-sm font-semibold text-slate-900">{mem.title}</h2>
                        <div className="text-xs text-slate-500 flex flex-wrap items-center gap-1.5">
                          <span className="capitalize text-sky-700 font-medium">{mem.category}</span>
                          <span aria-hidden="true">·</span>
                          <span>{mem.source === 'user' ? 'Authored by user' : 'Approved from Chat'}</span>
                          {proj && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-slate-700 font-medium">{proj.name}</span>
                            </>
                          )}
                          {mem.sensitivity === 'sensitive' && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="text-amber-700 font-medium">Sensitive (opt-in only)</span>
                            </>
                          )}
                          {mem.tags.length > 0 && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span className="font-mono">{mem.tags.join(' / ')}</span>
                            </>
                          )}
                        </div>
                      </div>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => startEdit(mem)}
                          className="p-1.5 text-slate-500 hover:text-sky-700 rounded-full hover:bg-white/75"
                          aria-label={`Edit memory ${mem.title}`}
                        >
                          <Edit3 className="w-3.5 h-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(mem)}
                          className="p-1.5 text-slate-500 hover:text-rose-600 rounded-full hover:bg-white/75"
                          aria-label={`Delete memory ${mem.title}`}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                    <p className="text-sm text-slate-700 leading-relaxed whitespace-pre-wrap">
                      {mem.content}
                    </p>
                  </>
                )}
              </div>
            );
          })}
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title="Delete Memory Record"
        description={`Permanently delete “${deleteTarget?.title ?? ''}” from long-term memory? AETHER will immediately stop referencing it.`}
        confirmLabel="Delete Memory"
        tone="danger"
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (deleteTarget) {
            void onDeleteMemory(deleteTarget.id);
          }
          setDeleteTarget(null);
        }}
      />
    </div>
  );
}
