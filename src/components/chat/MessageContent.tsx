import { useState, type ReactNode } from 'react';
import {
  BookmarkPlus,
  Check,
  Code2,
  Copy,
  Download,
  Eye,
  FileAudio,
  FileCode2,
  FileText,
  File as FileIcon,
  Maximize2,
  Pencil,
  RotateCcw,
  Sparkles,
  X,
} from 'lucide-react';
import type { EditedImageResult } from '../../types/aether';
import {
  getArtifactFilename,
  parseMessageContent,
  type ChatArtifact,
} from '../../lib/chatArtifacts';
import {
  downloadDataUrl,
  formatFileSize,
  type MessageMediaEntry,
} from '../../lib/fileAttachments';

interface MessageContentProps {
  rawContent: string;
  cachedArtifact?: ChatArtifact | null;
  mediaEntry?: MessageMediaEntry | null;
  onSaveArtifactToVault?: (artifact: ChatArtifact) => Promise<void>;
  onOpenArtifactInStudio?: (artifact: ChatArtifact) => void;
  onEditImageFromMessage?: (sourceName: string, dataUrl: string) => void;
  onUseImageAsInput?: (sourceName: string, dataUrl: string) => void;
}

type MarkdownBlock =
  | { kind: 'heading'; level: 1 | 2 | 3 | 4; text: string }
  | { kind: 'code'; language: string; code: string }
  | { kind: 'ul'; items: string[] }
  | { kind: 'ol'; items: string[] }
  | { kind: 'quote'; lines: string[] }
  | { kind: 'hr' }
  | { kind: 'paragraph'; text: string };

function isSafeHttpUrl(url: string): boolean {
  try {
    const parsed = new URL(url);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:';
  } catch {
    return false;
  }
}

function renderInlineMarkdown(text: string): ReactNode[] {
  const tokenRegex =
    /(`[^`\n]+`|\*\*[^*\n]+\*\*|\[([^\]\n]+)\]\((https?:\/\/[^\s)]+)\)|\*[^*\n]+\*)/g;
  const nodes: ReactNode[] = [];
  let lastIndex = 0;
  let match: RegExpExecArray | null;
  let keyIdx = 0;

  while ((match = tokenRegex.exec(text)) !== null) {
    if (match.index > lastIndex) {
      nodes.push(text.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (token.startsWith('`') && token.endsWith('`')) {
      nodes.push(
        <code
          key={`ic-${keyIdx++}`}
          className="px-1.5 py-0.5 rounded-md bg-white/[0.08] text-cyan-200 font-mono text-[12px]"
        >
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith('**') && token.endsWith('**')) {
      nodes.push(
        <strong key={`b-${keyIdx++}`} className="font-semibold text-white">
          {token.slice(2, -2)}
        </strong>,
      );
    } else if (token.startsWith('[') && match[2] && match[3] && isSafeHttpUrl(match[3])) {
      nodes.push(
        <a
          key={`a-${keyIdx++}`}
          href={match[3]}
          target="_blank"
          rel="noopener noreferrer"
          className="text-cyan-300 hover:text-cyan-200 underline decoration-cyan-400/50 underline-offset-2 font-medium"
        >
          {match[2]}
        </a>,
      );
    } else if (token.startsWith('*') && token.endsWith('*') && token.length > 2) {
      nodes.push(
        <em key={`em-${keyIdx++}`} className="italic text-zinc-200">
          {token.slice(1, -1)}
        </em>,
      );
    } else {
      nodes.push(token);
    }
    lastIndex = match.index + token.length;
  }

  if (lastIndex < text.length) {
    nodes.push(text.slice(lastIndex));
  }

  return nodes;
}

function parseMarkdownBlocks(input: string): MarkdownBlock[] {
  const lines = input.replace(/\r\n/g, '\n').split('\n');
  const blocks: MarkdownBlock[] = [];
  let i = 0;

  while (i < lines.length) {
    const line = lines[i];
    const trimmed = line.trim();

    if (!trimmed) {
      i += 1;
      continue;
    }

    if (trimmed.startsWith('```')) {
      const language = trimmed.slice(3).trim() || 'text';
      const codeLines: string[] = [];
      i += 1;
      while (i < lines.length && !lines[i].trim().startsWith('```')) {
        codeLines.push(lines[i]);
        i += 1;
      }
      if (i < lines.length) i += 1;
      blocks.push({ kind: 'code', language, code: codeLines.join('\n') });
      continue;
    }

    if (/^(-{3,}|\*{3,}|_{3,})$/.test(trimmed)) {
      blocks.push({ kind: 'hr' });
      i += 1;
      continue;
    }

    const headingMatch = /^(#{1,4})\s+(.*)$/.exec(trimmed);
    if (headingMatch) {
      const level = headingMatch[1].length as 1 | 2 | 3 | 4;
      blocks.push({ kind: 'heading', level, text: headingMatch[2].trim() });
      i += 1;
      continue;
    }

    if (trimmed.startsWith('>')) {
      const quoteLines: string[] = [];
      while (i < lines.length && lines[i].trim().startsWith('>')) {
        quoteLines.push(lines[i].trim().replace(/^>\s?/, ''));
        i += 1;
      }
      blocks.push({ kind: 'quote', lines: quoteLines });
      continue;
    }

    if (/^[-*+]\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^[-*+]\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^[-*+]\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ul', items });
      continue;
    }

    if (/^\d+\.\s+/.test(trimmed)) {
      const items: string[] = [];
      while (i < lines.length && /^\d+\.\s+/.test(lines[i].trim())) {
        items.push(lines[i].trim().replace(/^\d+\.\s+/, ''));
        i += 1;
      }
      blocks.push({ kind: 'ol', items });
      continue;
    }

    const paraLines: string[] = [line];
    i += 1;
    while (i < lines.length) {
      const nextTrimmed = lines[i].trim();
      if (
        !nextTrimmed ||
        nextTrimmed.startsWith('```') ||
        /^(#{1,4})\s+/.test(nextTrimmed) ||
        /^[-*+]\s+/.test(nextTrimmed) ||
        /^\d+\.\s+/.test(nextTrimmed) ||
        nextTrimmed.startsWith('>') ||
        /^(-{3,}|\*{3,}|_{3,})$/.test(nextTrimmed)
      ) {
        break;
      }
      paraLines.push(lines[i]);
      i += 1;
    }
    blocks.push({ kind: 'paragraph', text: paraLines.join('\n') });
  }

  return blocks;
}

function CodeBlockView({ language, code }: { language: string; code: string }) {
  const [copied, setCopied] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(code);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      // Ignore clipboard failures
    }
  };

  return (
    <div className="rounded-xl border border-white/10 bg-[#05070c] overflow-hidden my-2">
      <div className="px-3 py-1.5 border-b border-white/10 bg-white/[0.03] flex items-center justify-between gap-2">
        <span className="text-[11px] font-mono font-medium text-zinc-400">{language}</span>
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white font-medium"
        >
          {copied ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
          <span>{copied ? 'Copied' : 'Copy'}</span>
        </button>
      </div>
      <pre className="p-3 text-xs font-mono text-zinc-200 overflow-x-auto leading-relaxed">
        <code>{code}</code>
      </pre>
    </div>
  );
}

export function FormattedMarkdown({ content }: { content: string }) {
  const blocks = parseMarkdownBlocks(content);

  return (
    <div className="space-y-2.5 text-sm leading-relaxed text-zinc-200">
      {blocks.map((block, idx) => {
        if (block.kind === 'heading') {
          if (block.level === 1) {
            return (
              <h2 key={idx} className="text-base font-semibold text-white tracking-tight pt-1">
                {renderInlineMarkdown(block.text)}
              </h2>
            );
          }
          if (block.level === 2) {
            return (
              <h3 key={idx} className="text-[15px] font-semibold text-white tracking-tight pt-1">
                {renderInlineMarkdown(block.text)}
              </h3>
            );
          }
          return (
            <h4 key={idx} className="text-sm font-semibold text-zinc-100 pt-0.5">
              {renderInlineMarkdown(block.text)}
            </h4>
          );
        }

        if (block.kind === 'code') {
          return <CodeBlockView key={idx} language={block.language} code={block.code} />;
        }

        if (block.kind === 'ul') {
          return (
            <ul key={idx} className="list-disc pl-5 space-y-1 text-zinc-200">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="leading-relaxed">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ul>
          );
        }

        if (block.kind === 'ol') {
          return (
            <ol key={idx} className="list-decimal pl-5 space-y-1 text-zinc-200">
              {block.items.map((item, itemIdx) => (
                <li key={itemIdx} className="leading-relaxed">
                  {renderInlineMarkdown(item)}
                </li>
              ))}
            </ol>
          );
        }

        if (block.kind === 'quote') {
          return (
            <blockquote
              key={idx}
              className="border-l-2 border-cyan-400/60 pl-3 py-0.5 text-zinc-300 italic space-y-1"
            >
              {block.lines.map((qLine, qIdx) => (
                <p key={qIdx}>{renderInlineMarkdown(qLine)}</p>
              ))}
            </blockquote>
          );
        }

        if (block.kind === 'hr') {
          return <hr key={idx} className="border-white/10 my-2" />;
        }

        return (
          <p key={idx} className="whitespace-pre-line leading-relaxed">
            {renderInlineMarkdown(block.text)}
          </p>
        );
      })}
    </div>
  );
}

function EditedImageCard({
  edited,
  onEditAgain,
  onUseAsInput,
}: {
  edited: EditedImageResult;
  onEditAgain?: (sourceName: string, dataUrl: string) => void;
  onUseAsInput?: (sourceName: string, dataUrl: string) => void;
}) {
  const [showBefore, setShowBefore] = useState(false);

  const handleDownload = () => {
    const base = edited.sourceName.replace(/\.[^.]+$/, '') || 'aether-edited';
    downloadDataUrl(edited.afterDataUrl, `${base}-aether-edit.png`);
  };

  return (
    <div className="mt-3 overflow-hidden rounded-2xl border border-cyan-400/30 bg-[#050810]">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-white/10 bg-white/[0.03] px-3.5 py-2">
        <div className="flex items-center gap-2 min-w-0">
          <Sparkles className="h-3.5 w-3.5 text-cyan-300 shrink-0" />
          <span className="truncate text-xs font-semibold text-white">
            Edited Image · {edited.sourceName}
          </span>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => setShowBefore((v) => !v)}
            className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-white/[0.1]"
          >
            <RotateCcw className="h-3 w-3" />
            {showBefore ? 'View Edited' : 'Compare Original'}
          </button>
          {onEditAgain && (
            <button
              type="button"
              onClick={() => onEditAgain(edited.sourceName, edited.afterDataUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.05] px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/15"
            >
              <Pencil className="h-3 w-3" />
              Fine-Tune
            </button>
          )}
          {onUseAsInput && (
            <button
              type="button"
              onClick={() => onUseAsInput(edited.sourceName, edited.afterDataUrl)}
              className="inline-flex items-center gap-1 rounded-lg border border-cyan-400/35 bg-cyan-500/15 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-500/25"
            >
              Select as Input
            </button>
          )}
          <button
            type="button"
            onClick={handleDownload}
            className="inline-flex items-center gap-1 rounded-lg bg-white text-black px-2.5 py-1 text-[11px] font-semibold hover:bg-zinc-200"
          >
            <Download className="h-3 w-3" />
            Download
          </button>
        </div>
      </div>

      <div className="relative bg-black flex items-center justify-center p-3">
        <img
          src={showBefore ? edited.beforeDataUrl : edited.afterDataUrl}
          alt={edited.summary}
          className="max-h-96 max-w-full rounded-xl object-contain"
        />
        <span className="absolute left-5 top-5 rounded-md border border-white/15 bg-black/75 px-2 py-0.5 font-mono text-[10px] uppercase tracking-wider text-cyan-300">
          {showBefore ? 'Original' : 'Edited Output'}
        </span>
      </div>
      <div className="border-t border-white/10 px-3.5 py-2 text-[11px] text-zinc-400">
        {edited.summary}
      </div>
    </div>
  );
}

function ChatArtifactCard({
  artifact,
  onSaveToVault,
  onOpenInStudio,
}: {
  artifact: ChatArtifact;
  onSaveToVault?: (artifact: ChatArtifact) => Promise<void>;
  onOpenInStudio?: (artifact: ChatArtifact) => void;
}) {
  const lang = artifact.language.toLowerCase();
  const isHtml =
    lang === 'html' ||
    artifact.content.trimStart().toLowerCase().startsWith('<!doctype html') ||
    artifact.content.trimStart().toLowerCase().startsWith('<html');
  const isMarkdown = lang === 'markdown' || lang === 'md' || lang === 'text';

  const [viewMode, setViewMode] = useState<'rendered' | 'source'>(
    isHtml || isMarkdown ? 'rendered' : 'source',
  );
  const [expanded, setExpanded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState(false);

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(artifact.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignore clipboard failures
    }
  };

  const handleDownload = () => {
    const filename = getArtifactFilename(artifact);
    const mime = isHtml ? 'text/html;charset=utf-8' : 'text/plain;charset=utf-8';
    const blob = new Blob([artifact.content], { type: mime });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleSave = async () => {
    if (!onSaveToVault) return;
    await onSaveToVault(artifact);
    setSaved(true);
    setTimeout(() => setSaved(false), 2200);
  };

  const renderArtifactBody = (isModal: boolean) => {
    if (isHtml && viewMode === 'rendered') {
      return (
        <iframe
          title={`Live preview: ${artifact.title}`}
          sandbox="allow-scripts"
          srcDoc={artifact.content}
          className={`w-full bg-white ${isModal ? 'h-[72vh]' : 'h-80'} border-0`}
        />
      );
    }

    if (isMarkdown && viewMode === 'rendered') {
      return (
        <div
          className={`p-4 sm:p-5 bg-[#060910] overflow-y-auto ${
            isModal ? 'max-h-[75vh]' : 'max-h-96'
          }`}
        >
          <FormattedMarkdown content={artifact.content} />
        </div>
      );
    }

    return (
      <pre
        className={`p-4 text-xs font-mono text-zinc-200 overflow-auto leading-relaxed bg-[#05070c] ${
          isModal ? 'max-h-[75vh]' : 'max-h-96'
        }`}
      >
        <code>{artifact.content}</code>
      </pre>
    );
  };

  return (
    <>
      <div className="mt-3 rounded-2xl border border-cyan-400/25 bg-[#060910] overflow-hidden">
        <div className="px-3.5 py-2.5 border-b border-white/10 bg-white/[0.03] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            {isMarkdown ? (
              <FileText className="w-4 h-4 text-cyan-300 shrink-0" />
            ) : (
              <FileCode2 className="w-4 h-4 text-cyan-300 shrink-0" />
            )}
            <span className="text-xs font-semibold text-white truncate">{artifact.title}</span>
            <span className="text-[11px] font-mono text-zinc-400 shrink-0">
              · {artifact.language}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {(isHtml || isMarkdown) && (
              <button
                type="button"
                onClick={() => setViewMode((v) => (v === 'rendered' ? 'source' : 'rendered'))}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition-colors"
              >
                {viewMode === 'rendered' ? (
                  <>
                    <Code2 className="w-3 h-3" />
                    <span>Source</span>
                  </>
                ) : (
                  <>
                    <Eye className="w-3 h-3" />
                    <span>Preview</span>
                  </>
                )}
              </button>
            )}

            <button
              type="button"
              onClick={() => setExpanded(true)}
              className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-white/[0.06] hover:bg-white/[0.12] text-[11px] font-medium text-zinc-200 transition-colors"
              title="Open fullscreen reader"
            >
              <Maximize2 className="w-3 h-3" />
              <span>Expand</span>
            </button>

            <button
              type="button"
              onClick={() => void handleCopy()}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white font-medium px-1.5 py-1"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
              <span>{copied ? 'Copied' : 'Copy'}</span>
            </button>

            <button
              type="button"
              onClick={handleDownload}
              className="inline-flex items-center gap-1 text-[11px] text-zinc-300 hover:text-white font-medium px-1.5 py-1"
            >
              <Download className="w-3.5 h-3.5" />
              <span>Download</span>
            </button>

            {onSaveToVault && (
              <button
                type="button"
                onClick={() => void handleSave()}
                className="inline-flex items-center gap-1 text-[11px] text-cyan-300 hover:text-cyan-200 font-medium px-1.5 py-1"
              >
                {saved ? (
                  <Check className="w-3.5 h-3.5 text-emerald-400" />
                ) : (
                  <BookmarkPlus className="w-3.5 h-3.5" />
                )}
                <span>{saved ? 'Saved' : 'Save to Vault'}</span>
              </button>
            )}

            {onOpenInStudio && (
              <button
                type="button"
                onClick={() => onOpenInStudio(artifact)}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-cyan-500/20 border border-cyan-400/35 hover:bg-cyan-500/30 text-[11px] font-semibold text-cyan-200 transition-colors"
              >
                <Sparkles className="w-3 h-3" />
                <span>Open in Studio</span>
              </button>
            )}
          </div>
        </div>

        {renderArtifactBody(false)}
      </div>

      {expanded && (
        <div
          className="fixed inset-0 z-50 bg-black/80 flex items-center justify-center p-4 sm:p-6"
          role="dialog"
          aria-modal="true"
          aria-label={artifact.title}
        >
          <div className="w-full max-w-4xl rounded-3xl overflow-hidden flex flex-col max-h-[90vh] shadow-2xl border border-white/15 bg-[#070910]">
            <div className="px-5 py-3.5 border-b border-white/10 bg-white/[0.03] flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2.5 min-w-0">
                <FileCode2 className="w-4 h-4 text-cyan-300 shrink-0" />
                <h3 className="text-sm font-semibold text-white truncate">{artifact.title}</h3>
                <span className="text-xs font-mono text-zinc-400">· {artifact.language}</span>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                {(isHtml || isMarkdown) && (
                  <button
                    type="button"
                    onClick={() => setViewMode((v) => (v === 'rendered' ? 'source' : 'rendered'))}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/12 bg-white/[0.05] text-xs font-medium text-zinc-200"
                  >
                    {viewMode === 'rendered' ? <Code2 className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
                    <span>{viewMode === 'rendered' ? 'View Source' : 'Rendered Preview'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => void handleCopy()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/12 bg-white/[0.05] text-xs font-medium text-zinc-200"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Copied' : 'Copy'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleDownload}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-white/12 bg-white/[0.05] text-xs font-medium text-zinc-200"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Download</span>
                </button>
                {onOpenInStudio && (
                  <button
                    type="button"
                    onClick={() => {
                      setExpanded(false);
                      onOpenInStudio(artifact);
                    }}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-cyan-500 text-black text-xs font-semibold"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>Open in Studio</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setExpanded(false)}
                  aria-label="Close artifact reader"
                  className="p-1.5 rounded-xl hover:bg-white/10 text-zinc-300"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
            <div className="flex-1 overflow-auto bg-[#05070c]">{renderArtifactBody(true)}</div>
          </div>
        </div>
      )}
    </>
  );
}

export function MessageContent({
  rawContent,
  cachedArtifact,
  mediaEntry,
  onSaveArtifactToVault,
  onOpenArtifactInStudio,
  onEditImageFromMessage,
  onUseImageAsInput,
}: MessageContentProps) {
  const { body, artifact } = parseMessageContent(rawContent, cachedArtifact);

  return (
    <div className="space-y-2.5">
      {/* User-attached images & files */}
      {mediaEntry?.attachments && mediaEntry.attachments.length > 0 && (
        <div className="flex flex-wrap gap-2">
          {mediaEntry.attachments.map((att) =>
            att.kind === 'image' && att.previewUrl ? (
              <div
                key={att.id}
                className="group relative overflow-hidden rounded-2xl border border-white/12 bg-black"
              >
                <img
                  src={att.previewUrl}
                  alt={att.name}
                  className="h-32 w-auto max-w-[220px] object-cover"
                />
                <div className="flex items-center justify-between gap-2 bg-[#070a12] px-2.5 py-1.5 text-[10px] text-zinc-300">
                  <span className="truncate max-w-[115px]">{att.name}</span>
                  <div className="flex items-center gap-1">
                    {onEditImageFromMessage && (
                      <button
                        type="button"
                        onClick={() => onEditImageFromMessage(att.name, att.previewUrl!)}
                        className="rounded px-1.5 py-0.5 text-cyan-300 hover:bg-cyan-500/15"
                        title="Edit image"
                      >
                        Edit
                      </button>
                    )}
                    {onUseImageAsInput && (
                      <button
                        type="button"
                        onClick={() => onUseImageAsInput(att.name, att.previewUrl!)}
                        className="rounded px-1.5 py-0.5 text-zinc-300 hover:bg-white/10"
                        title="Re-select image for next message"
                      >
                        Select
                      </button>
                    )}
                  </div>
                </div>
              </div>
            ) : (
              <div
                key={att.id}
                className="flex items-center gap-2 rounded-xl border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-xs text-zinc-200"
              >
                {att.kind === 'audio' ? (
                  <FileAudio className="h-3.5 w-3.5 text-cyan-300" />
                ) : att.kind === 'text' ? (
                  <FileCode2 className="h-3.5 w-3.5 text-cyan-300" />
                ) : att.kind === 'pdf' ? (
                  <FileText className="h-3.5 w-3.5 text-cyan-300" />
                ) : (
                  <FileIcon className="h-3.5 w-3.5 text-cyan-300" />
                )}
                <span className="max-w-[160px] truncate font-medium">{att.name}</span>
                <span className="text-[10px] text-zinc-400">{formatFileSize(att.size)}</span>
              </div>
            ),
          )}
        </div>
      )}

      {body && <FormattedMarkdown content={body} />}

      {/* AI-directed real edited image output */}
      {mediaEntry?.editedImage && (
        <EditedImageCard
          edited={mediaEntry.editedImage}
          onEditAgain={onEditImageFromMessage}
          onUseAsInput={onUseImageAsInput}
        />
      )}

      {artifact && (
        <ChatArtifactCard
          artifact={artifact}
          onSaveToVault={onSaveArtifactToVault}
          onOpenInStudio={onOpenArtifactInStudio}
        />
      )}
    </div>
  );
}

