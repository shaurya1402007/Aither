import React from 'react';
import {
  Check,
  FileAudio,
  FileCode2,
  FileText,
  File as FileIcon,
  Pencil,
  X,
} from 'lucide-react';
import type { ChatAttachment } from '../../types/aether';
import { formatFileSize } from '../../lib/fileAttachments';

interface AttachmentTrayProps {
  attachments: ChatAttachment[];
  onToggleSelect: (id: string) => void;
  onRemove: (id: string) => void;
  onEditImage: (attachment: ChatAttachment) => void;
  compact?: boolean;
}

export const AttachmentTray: React.FC<AttachmentTrayProps> = ({
  attachments,
  onToggleSelect,
  onRemove,
  onEditImage,
  compact = false,
}) => {
  if (attachments.length === 0) return null;

  const imageCount = attachments.filter((a) => a.kind === 'image').length;

  return (
    <div className={compact ? 'mb-2.5' : 'mb-3'}>
      {imageCount > 0 && (
        <div className="mb-1.5 flex items-center justify-between text-[10px] text-zinc-400">
          <span>
            Click an image to select/target it for AETHER, or use the edit icon to crop & adjust.
          </span>
          <span className="font-mono text-cyan-300/80">
            {attachments.filter((a) => a.selected).length}/{attachments.length} selected
          </span>
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        {attachments.map((att) => {
          if (att.kind === 'image' && att.previewUrl) {
            return (
              <div
                key={att.id}
                className={`group relative flex items-center gap-2 rounded-2xl border p-1.5 pr-2 transition-all ${
                  att.selected
                    ? 'border-cyan-400/70 bg-cyan-500/12 shadow-[0_0_20px_rgba(34,211,238,0.18)]'
                    : 'border-white/12 bg-white/[0.04] hover:border-white/25'
                }`}
              >
                <button
                  type="button"
                  onClick={() => onToggleSelect(att.id)}
                  className="relative h-12 w-12 shrink-0 overflow-hidden rounded-xl border border-white/10 bg-black focus:outline-none"
                  title={att.selected ? 'Selected for AETHER (click to unselect)' : 'Click to select this image'}
                >
                  <img
                    src={att.previewUrl}
                    alt={att.name}
                    className="h-full w-full object-cover"
                  />
                  {att.selected && (
                    <span className="absolute right-1 top-1 flex h-4 w-4 items-center justify-center rounded-full bg-cyan-400 text-black shadow">
                      <Check className="h-2.5 w-2.5 stroke-[3]" />
                    </span>
                  )}
                </button>
                <div className="min-w-0 max-w-[130px]">
                  <button
                    type="button"
                    onClick={() => onToggleSelect(att.id)}
                    className="block w-full truncate text-left text-[11px] font-medium text-zinc-100"
                  >
                    {att.name}
                  </button>
                  <div className="mt-0.5 flex items-center gap-1.5 text-[10px] text-zinc-400">
                    <span>{formatFileSize(att.size)}</span>
                    {att.selected && <span className="text-cyan-300">Selected</span>}
                  </div>
                </div>
                <div className="flex flex-col gap-1">
                  <button
                    type="button"
                    onClick={() => onEditImage(att)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/12 bg-white/[0.06] text-cyan-300 hover:border-cyan-400/50 hover:bg-cyan-500/20"
                    title="Select region & edit image"
                    aria-label={`Edit ${att.name}`}
                  >
                    <Pencil className="h-3 w-3" />
                  </button>
                  <button
                    type="button"
                    onClick={() => onRemove(att.id)}
                    className="flex h-6 w-6 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                    title="Remove attachment"
                    aria-label={`Remove ${att.name}`}
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              </div>
            );
          }

          const Icon =
            att.kind === 'audio'
              ? FileAudio
              : att.kind === 'text'
                ? FileCode2
                : att.kind === 'pdf'
                  ? FileText
                  : FileIcon;

          return (
            <div
              key={att.id}
              className={`flex items-center gap-2 rounded-2xl border px-2.5 py-2 transition-colors ${
                att.selected
                  ? 'border-cyan-400/60 bg-cyan-500/12'
                  : 'border-white/12 bg-white/[0.04] hover:border-white/25'
              }`}
            >
              <button
                type="button"
                onClick={() => onToggleSelect(att.id)}
                className="flex items-center gap-2 text-left"
                title="Toggle file selection"
              >
                <div className="flex h-8 w-8 items-center justify-center rounded-xl border border-white/10 bg-white/[0.05] text-cyan-300">
                  <Icon className="h-4 w-4" />
                </div>
                <div className="max-w-[150px]">
                  <p className="truncate text-[11px] font-medium text-zinc-100">{att.name}</p>
                  <p className="text-[10px] text-zinc-400">
                    {att.kind.toUpperCase()} · {formatFileSize(att.size)}
                  </p>
                </div>
              </button>
              <button
                type="button"
                onClick={() => onRemove(att.id)}
                className="flex h-6 w-6 items-center justify-center rounded-lg text-zinc-400 hover:bg-rose-500/20 hover:text-rose-300"
                aria-label={`Remove ${att.name}`}
              >
                <X className="h-3 w-3" />
              </button>
            </div>
          );
        })}
      </div>
    </div>
  );
};
