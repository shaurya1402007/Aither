import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  setDoc,
  Timestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from 'firebase/firestore';
import {
  FIELD_LIMITS,
  type ActivityActor,
  type ActivityCategory,
  type ActivityLogRecord,
  type ActivityOutcome,
  type AetherModelId,
  type AgentId,
  type ChatMessageRecord,
  type ChatThreadRecord,
  type Citation,
  type MemoryCategory,
  type MemoryRecord,
  type MemorySensitivity,
  type MemorySource,
  type ProjectAccent,
  type ProjectRecord,
  type ProjectStatus,
  type TaskPriority,
  type TaskRecord,
  type TaskStatus,
  type TaskStep,
  type ThinkingDepth,
  type UserSettingsRecord,
} from '../types/aether';
import { db, handleFirestoreError, OperationType } from './firebase';

function makeSafeId(prefix: string): string {
  const rand = crypto.randomUUID().replace(/-/g, '').slice(0, 14);
  return `${prefix}_${rand}`;
}

function clamp(value: string, max: number): string {
  return value.replace(/\0/g, '').trim().slice(0, max);
}

function toIso(value: unknown): string {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }
  if (typeof value === 'string') return value;
  return new Date().toISOString();
}

function sortByUpdatedDesc<T extends { updatedAt?: string; createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const aTime = new Date(a.updatedAt ?? a.createdAt).getTime();
    const bTime = new Date(b.updatedAt ?? b.createdAt).getTime();
    return bTime - aTime;
  });
}

function sortByCreatedAsc<T extends { createdAt: string }>(items: T[]): T[] {
  return [...items].sort((a, b) => new Date(a.createdAt).getTime() - new Date(b.createdAt).getTime());
}

export const DEFAULT_SETTINGS = (uid: string, displayName: string): UserSettingsRecord => ({
  ownerId: uid,
  displayName: clamp(displayName || 'Operator', FIELD_LIMITS.DISPLAY_NAME_MAX) || 'Operator',
  activeModel: 'gemini-4-hydrogen',
  thinkingLevel: 'MEDIUM',
  requireApprovalForMemory: true,
  requireApprovalForConsequential: true,
  maxRetries: 2,
  reducedMotion: false,
  createdAt: new Date().toISOString(),
  updatedAt: new Date().toISOString(),
});

// --- User Settings ---

export async function loadOrCreateSettings(uid: string, fallbackName: string): Promise<UserSettingsRecord> {
  const path = `users/${uid}`;
  const ref = doc(db, 'users', uid);
  try {
    const snap = await getDoc(ref);
    if (snap.exists()) {
      const d = snap.data();
      return {
        ownerId: String(d.ownerId ?? uid),
        displayName: String(d.displayName ?? fallbackName),
        activeModel: (d.activeModel as AetherModelId) ?? 'gemini-4-hydrogen',
        thinkingLevel: (d.thinkingLevel as ThinkingDepth) ?? 'MEDIUM',
        requireApprovalForMemory: Boolean(d.requireApprovalForMemory ?? true),
        requireApprovalForConsequential: Boolean(d.requireApprovalForConsequential ?? true),
        maxRetries: Number(d.maxRetries ?? 2),
        reducedMotion: Boolean(d.reducedMotion ?? false),
        createdAt: toIso(d.createdAt),
        updatedAt: toIso(d.updatedAt),
      };
    }

    const displayName = clamp(fallbackName || 'Operator', FIELD_LIMITS.DISPLAY_NAME_MAX) || 'Operator';
    await setDoc(ref, {
      ownerId: uid,
      displayName,
      activeModel: 'gemini-4-hydrogen',
      thinkingLevel: 'MEDIUM',
      requireApprovalForMemory: true,
      requireApprovalForConsequential: true,
      maxRetries: 2,
      reducedMotion: false,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return DEFAULT_SETTINGS(uid, displayName);
  } catch (error) {
    handleFirestoreError(error, OperationType.WRITE, path);
  }
}

export async function saveUserSettings(
  uid: string,
  patch: Pick<
    UserSettingsRecord,
    | 'displayName'
    | 'activeModel'
    | 'thinkingLevel'
    | 'requireApprovalForMemory'
    | 'requireApprovalForConsequential'
    | 'maxRetries'
    | 'reducedMotion'
  >,
): Promise<void> {
  const path = `users/${uid}`;
  try {
    await updateDoc(doc(db, 'users', uid), {
      displayName: clamp(patch.displayName || 'Operator', FIELD_LIMITS.DISPLAY_NAME_MAX) || 'Operator',
      activeModel: patch.activeModel,
      thinkingLevel: patch.thinkingLevel,
      requireApprovalForMemory: Boolean(patch.requireApprovalForMemory),
      requireApprovalForConsequential: Boolean(patch.requireApprovalForConsequential),
      maxRetries: Math.max(1, Math.min(3, Math.round(patch.maxRetries))),
      reducedMotion: Boolean(patch.reducedMotion),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Projects ---

export function subscribeProjects(
  uid: string,
  onData: (projects: ProjectRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'projects'), where('ownerId', '==', uid), limit(50));
  return onSnapshot(
    q,
    (snap) => {
      const rows: ProjectRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          name: String(data.name ?? ''),
          summary: String(data.summary ?? ''),
          status: (data.status as ProjectStatus) ?? 'active',
          accent: (data.accent as ProjectAccent) ?? 'cyan',
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      });
      onData(sortByUpdatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'projects');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createProject(
  uid: string,
  input: { name: string; summary: string; accent: ProjectAccent },
): Promise<string> {
  const id = makeSafeId('proj');
  const path = `projects/${id}`;
  try {
    await setDoc(doc(db, 'projects', id), {
      ownerId: uid,
      name: clamp(input.name, FIELD_LIMITS.PROJECT_NAME_MAX),
      summary: clamp(input.summary, FIELD_LIMITS.PROJECT_SUMMARY_MAX),
      status: 'active',
      accent: input.accent,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateProjectMeta(
  projectId: string,
  patch: { name: string; summary: string; accent: ProjectAccent },
): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      name: clamp(patch.name, FIELD_LIMITS.PROJECT_NAME_MAX),
      summary: clamp(patch.summary, FIELD_LIMITS.PROJECT_SUMMARY_MAX),
      accent: patch.accent,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function updateProjectStatus(projectId: string, status: ProjectStatus): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await updateDoc(doc(db, 'projects', projectId), {
      status,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteProject(projectId: string): Promise<void> {
  const path = `projects/${projectId}`;
  try {
    await deleteDoc(doc(db, 'projects', projectId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Tasks ---

export function subscribeTasks(
  uid: string,
  onData: (tasks: TaskRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'tasks'), where('ownerId', '==', uid), limit(80));
  return onSnapshot(
    q,
    (snap) => {
      const rows: TaskRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          projectId: String(data.projectId ?? ''),
          title: String(data.title ?? ''),
          description: String(data.description ?? ''),
          status: (data.status as TaskStatus) ?? 'queued',
          priority: (data.priority as TaskPriority) ?? 'medium',
          assignedAgent: (data.assignedAgent as AgentId) ?? 'planner',
          steps: Array.isArray(data.steps) ? (data.steps as TaskStep[]) : [],
          verificationSummary: String(data.verificationSummary ?? ''),
          retryCount: Number(data.retryCount ?? 0),
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      });
      onData(sortByUpdatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'tasks');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createTask(
  uid: string,
  input: {
    title: string;
    description: string;
    projectId?: string;
    priority: TaskPriority;
    assignedAgent: AgentId;
    status?: TaskStatus;
    steps?: TaskStep[];
    verificationSummary?: string;
  },
): Promise<string> {
  const id = makeSafeId('task');
  const path = `tasks/${id}`;
  try {
    await setDoc(doc(db, 'tasks', id), {
      ownerId: uid,
      projectId: input.projectId ? clamp(input.projectId, 128) : '',
      title: clamp(input.title, FIELD_LIMITS.TASK_TITLE_MAX),
      description: clamp(input.description, FIELD_LIMITS.TASK_DESC_MAX),
      status: input.status ?? (input.steps && input.steps.length > 0 ? 'planned' : 'queued'),
      priority: input.priority,
      assignedAgent: clamp(input.assignedAgent, 64),
      steps: (input.steps ?? []).slice(0, FIELD_LIMITS.TASK_STEPS_MAX),
      verificationSummary: clamp(input.verificationSummary ?? '', 1000),
      retryCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateTaskExecution(
  taskId: string,
  patch: {
    status: TaskStatus;
    steps: TaskStep[];
    assignedAgent: AgentId;
    verificationSummary: string;
    retryCount: number;
  },
): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await updateDoc(doc(db, 'tasks', taskId), {
      status: patch.status,
      steps: patch.steps.slice(0, FIELD_LIMITS.TASK_STEPS_MAX),
      assignedAgent: clamp(patch.assignedAgent, 64),
      verificationSummary: clamp(patch.verificationSummary, 1000),
      retryCount: Math.max(0, Math.min(5, Math.round(patch.retryCount))),
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteTask(taskId: string): Promise<void> {
  const path = `tasks/${taskId}`;
  try {
    await deleteDoc(doc(db, 'tasks', taskId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Memories ---

export function subscribeMemories(
  uid: string,
  onData: (memories: MemoryRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'memories'), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows: MemoryRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          projectId: String(data.projectId ?? ''),
          category: (data.category as MemoryCategory) ?? 'note',
          title: String(data.title ?? ''),
          content: String(data.content ?? ''),
          tags: Array.isArray(data.tags) ? data.tags.map(String) : [],
          approvedByUser: Boolean(data.approvedByUser),
          sensitivity: (data.sensitivity as MemorySensitivity) ?? 'standard',
          source: (data.source as MemorySource) ?? 'user',
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      });
      onData(sortByUpdatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'memories');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createApprovedMemory(
  uid: string,
  input: {
    title: string;
    content: string;
    category: MemoryCategory;
    projectId?: string;
    tags: string[];
    sensitivity?: MemorySensitivity;
    source: MemorySource;
  },
): Promise<string> {
  const id = makeSafeId('mem');
  const path = `memories/${id}`;
  const safeTags = input.tags
    .map((t) => clamp(t, 48))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.MEMORY_TAGS_MAX);

  try {
    await setDoc(doc(db, 'memories', id), {
      ownerId: uid,
      projectId: input.projectId ? clamp(input.projectId, 128) : '',
      category: input.category,
      title: clamp(input.title, FIELD_LIMITS.MEMORY_TITLE_MAX),
      content: clamp(input.content, FIELD_LIMITS.MEMORY_CONTENT_MAX),
      tags: safeTags,
      approvedByUser: true,
      sensitivity: input.sensitivity ?? 'standard',
      source: input.source,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function updateMemoryRecord(
  memoryId: string,
  patch: {
    title: string;
    content: string;
    category: MemoryCategory;
    tags: string[];
    sensitivity: MemorySensitivity;
  },
): Promise<void> {
  const path = `memories/${memoryId}`;
  const safeTags = patch.tags
    .map((t) => clamp(t, 48))
    .filter(Boolean)
    .slice(0, FIELD_LIMITS.MEMORY_TAGS_MAX);
  try {
    await updateDoc(doc(db, 'memories', memoryId), {
      title: clamp(patch.title, FIELD_LIMITS.MEMORY_TITLE_MAX),
      content: clamp(patch.content, FIELD_LIMITS.MEMORY_CONTENT_MAX),
      category: patch.category,
      tags: safeTags,
      sensitivity: patch.sensitivity,
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

export async function deleteMemoryRecord(memoryId: string): Promise<void> {
  const path = `memories/${memoryId}`;
  try {
    await deleteDoc(doc(db, 'memories', memoryId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, path);
  }
}

// --- Chat Threads & Messages ---

export function subscribeThreads(
  uid: string,
  onData: (threads: ChatThreadRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'threads'), where('ownerId', '==', uid), limit(30));
  return onSnapshot(
    q,
    (snap) => {
      const rows: ChatThreadRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          projectId: String(data.projectId ?? ''),
          title: String(data.title ?? 'Session'),
          activeAgent: (data.activeAgent as AgentId) ?? 'aether_core',
          messageCount: Number(data.messageCount ?? 0),
          createdAt: toIso(data.createdAt),
          updatedAt: toIso(data.updatedAt),
        };
      });
      onData(sortByUpdatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'threads');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function createThread(
  uid: string,
  input: { title: string; projectId?: string; activeAgent?: AgentId },
): Promise<string> {
  const id = makeSafeId('thr');
  const path = `threads/${id}`;
  try {
    await setDoc(doc(db, 'threads', id), {
      ownerId: uid,
      projectId: input.projectId ? clamp(input.projectId, 128) : '',
      title: clamp(input.title || 'New Session', FIELD_LIMITS.THREAD_TITLE_MAX),
      activeAgent: input.activeAgent ?? 'aether_core',
      messageCount: 0,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function deleteThread(uid: string, threadId: string): Promise<void> {
  const messagesPath = `threads/${threadId}/messages`;
  try {
    const msgs = await getDocs(
      query(collection(db, 'threads', threadId, 'messages'), where('ownerId', '==', uid), limit(200)),
    );
    for (const m of msgs.docs) {
      await deleteDoc(m.ref);
    }
    await deleteDoc(doc(db, 'threads', threadId));
  } catch (error) {
    handleFirestoreError(error, OperationType.DELETE, messagesPath);
  }
}

export function subscribeThreadMessages(
  uid: string,
  threadId: string,
  onData: (messages: ChatMessageRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(
    collection(db, 'threads', threadId, 'messages'),
    where('ownerId', '==', uid),
    limit(100),
  );
  return onSnapshot(
    q,
    (snap) => {
      const rows: ChatMessageRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          threadId: String(data.threadId ?? threadId),
          role: (data.role as 'user' | 'assistant' | 'system') ?? 'assistant',
          content: String(data.content ?? ''),
          agentId: (data.agentId as AgentId) ?? 'aether_core',
          modelUsed: String(data.modelUsed ?? ''),
          citations: Array.isArray(data.citations) ? (data.citations as Citation[]) : [],
          planSummary: String(data.planSummary ?? ''),
          verified: Boolean(data.verified),
          createdAt: toIso(data.createdAt),
        };
      });
      onData(sortByCreatedAsc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, `threads/${threadId}/messages`);
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function appendThreadMessage(
  uid: string,
  threadId: string,
  currentCount: number,
  input: {
    role: 'user' | 'assistant' | 'system';
    content: string;
    agentId: AgentId;
    modelUsed: string;
    citations?: Citation[];
    planSummary?: string;
    verified: boolean;
  },
): Promise<string> {
  const id = makeSafeId('msg');
  const path = `threads/${threadId}/messages/${id}`;
  try {
    await setDoc(doc(db, 'threads', threadId, 'messages', id), {
      ownerId: uid,
      threadId,
      role: input.role,
      content: clamp(input.content, FIELD_LIMITS.MESSAGE_CONTENT_MAX) || '(empty)',
      agentId: clamp(input.agentId, 64),
      modelUsed: clamp(input.modelUsed, 64),
      citations: (input.citations ?? []).slice(0, 20),
      planSummary: clamp(input.planSummary ?? '', 2000),
      verified: Boolean(input.verified),
      createdAt: serverTimestamp(),
    });
    await updateDoc(doc(db, 'threads', threadId), {
      activeAgent: clamp(input.agentId, 64),
      messageCount: Math.min(500, currentCount + 1),
      updatedAt: serverTimestamp(),
    });
    return id;
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}

export async function renameThread(threadId: string, title: string): Promise<void> {
  const path = `threads/${threadId}`;
  try {
    await updateDoc(doc(db, 'threads', threadId), {
      title: clamp(title, FIELD_LIMITS.THREAD_TITLE_MAX) || 'Session',
      updatedAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.UPDATE, path);
  }
}

// --- Activity Audit Logs (Append-only) ---

export function subscribeActivityLogs(
  uid: string,
  onData: (logs: ActivityLogRecord[]) => void,
  onError: (err: Error) => void,
): Unsubscribe {
  const q = query(collection(db, 'activityLogs'), where('ownerId', '==', uid), limit(100));
  return onSnapshot(
    q,
    (snap) => {
      const rows: ActivityLogRecord[] = snap.docs.map((d) => {
        const data = d.data();
        return {
          id: d.id,
          ownerId: String(data.ownerId),
          actor: (data.actor as ActivityActor) ?? 'aether_core',
          category: (data.category as ActivityCategory) ?? 'system',
          action: String(data.action ?? ''),
          outcome: (data.outcome as ActivityOutcome) ?? 'success',
          requiresApproval: Boolean(data.requiresApproval),
          approved: Boolean(data.approved),
          details: String(data.details ?? ''),
          createdAt: toIso(data.createdAt),
        };
      });
      onData(sortByUpdatedDesc(rows));
    },
    (error) => {
      try {
        handleFirestoreError(error, OperationType.LIST, 'activityLogs');
      } catch (wrapped) {
        onError(wrapped as Error);
      }
    },
  );
}

export async function recordActivityLog(
  uid: string,
  input: {
    actor: ActivityActor;
    category: ActivityCategory;
    action: string;
    outcome: ActivityOutcome;
    requiresApproval?: boolean;
    approved?: boolean;
    details: string;
  },
): Promise<void> {
  const id = makeSafeId('act');
  const path = `activityLogs/${id}`;
  try {
    await setDoc(doc(db, 'activityLogs', id), {
      ownerId: uid,
      actor: input.actor,
      category: input.category,
      action: clamp(input.action, FIELD_LIMITS.ACTIVITY_ACTION_MAX),
      outcome: input.outcome,
      requiresApproval: Boolean(input.requiresApproval ?? false),
      approved: Boolean(input.approved ?? true),
      details: clamp(input.details, FIELD_LIMITS.ACTIVITY_DETAILS_MAX),
      createdAt: serverTimestamp(),
    });
  } catch (error) {
    handleFirestoreError(error, OperationType.CREATE, path);
  }
}
