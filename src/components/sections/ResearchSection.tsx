import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertTriangle,
  Brain,
  CheckCircle2,
  Database,
  ExternalLink,
  FastForward,
  Globe,
  Loader2,
  Play,
  Rewind,
  Scale,
  Search,
  ShieldAlert,
  Video,
  VolumeX,
} from 'lucide-react';
import type {
  AetherResearchResponse,
  MacMediaCommand,
  VideoResult,
  VideoSearchResponse,
} from '../../types/aether';

interface ResearchSectionProps {
  halted: boolean;
  loading: boolean;
  error: string | null;
  result: AetherResearchResponse | null;
  lastQuery: string;
  videoLoading: boolean;
  videoError: string | null;
  videoResult: VideoSearchResponse | null;
  lastVideoQuery: string;
  macOnline: boolean;
  initialTab?: 'web' | 'video';
  onRunResearch: (query: string, focusNotes: string) => Promise<void>;
  onSearchVideos: (query: string) => Promise<void>;
  onOpenVideoInBrowser: (video: VideoResult, browser?: string) => Promise<void>;
  onControlVideoPlayback: (command: MacMediaCommand, browser?: string) => Promise<void>;
  onSaveResearchToMemory: (title: string, content: string) => Promise<void>;
}

const LIVE_PRESETS = [
  { label: 'India Top News Today', query: 'Aaj ki top breaking news India today latest updates' },
  { label: 'Live Weather (Delhi)', query: 'Current weather in Delhi today temperature and forecast' },
  { label: 'Bigg Boss / Show Trends', query: 'Bigg Boss latest official eviction update vs unofficial voting trends today' },
  { label: 'AI & Tech Releases', query: 'Latest major AI model releases and developer updates this week' },
];

const VIDEO_PRESETS = [
  { label: 'Beginner Python Tutorial', query: 'best beginner Python tutorial full course' },
  { label: "Today's Tech News Videos", query: 'today technology news update' },
  { label: 'Digital Electronics Explained', query: 'digital electronics logic gates explained' },
  { label: 'AI Engineering Breakdown', query: 'LLM agents architecture explained' },
];

export function ResearchSection({
  halted,
  loading,
  error,
  result,
  lastQuery,
  videoLoading,
  videoError,
  videoResult,
  lastVideoQuery,
  macOnline,
  initialTab = 'web',
  onRunResearch,
  onSearchVideos,
  onOpenVideoInBrowser,
  onControlVideoPlayback,
  onSaveResearchToMemory,
}: ResearchSectionProps) {
  const [activeTab, setActiveTab] = useState<'web' | 'video'>(initialTab);
  const [query, setQuery] = useState(lastQuery);
  const [focusNotes, setFocusNotes] = useState('');
  const [savedNotice, setSavedNotice] = useState(false);

  const [videoQuery, setVideoQuery] = useState(lastVideoQuery);
  const [targetBrowser, setTargetBrowser] = useState<'Google Chrome' | 'Safari' | 'Arc'>('Google Chrome');
  const [playbackNotice, setPlaybackNotice] = useState<string | null>(null);

  // Sync tab when voice triggers a live video search
  useEffect(() => {
    setActiveTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    if (lastVideoQuery) {
      setVideoQuery(lastVideoQuery);
    }
  }, [lastVideoQuery]);

  const showVideoTab = activeTab === 'video';

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!query.trim() || loading || halted) return;
    setSavedNotice(false);
    await onRunResearch(query.trim(), focusNotes.trim());
  };

  const handleVideoSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!videoQuery.trim() || videoLoading || halted) return;
    setPlaybackNotice(null);
    await onSearchVideos(videoQuery.trim());
  };

  const handleSave = async () => {
    if (!result) return;
    await onSaveResearchToMemory(
      `Research: ${lastQuery.slice(0, 120)}`,
      `${result.summary.slice(0, 3200)}\n\nSources: ${result.citations.map((c) => c.url).join(', ')}`,
    );
    setSavedNotice(true);
  };

  const handleMediaAction = async (cmd: MacMediaCommand) => {
    setPlaybackNotice(null);
    await onControlVideoPlayback(cmd, targetBrowser);
    setPlaybackNotice(`Dispatched "${cmd.replace('_', ' ')}" control to ${targetBrowser}.`);
  };

  return (
    <div className="max-w-5xl mx-auto px-4 lg:px-8 py-6 lg:py-8 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">Live Web & Video Intelligence</h1>
          <p className="text-sm text-slate-600 mt-1">
            Multi-source live internet research with conflict/freshness checks and live-verified video discovery with Mac browser playback control.
          </p>
        </div>

        <div className="glass-control p-1 rounded-full inline-flex items-center gap-1">
          <button
            type="button"
            onClick={() => setActiveTab('web')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              !showVideoTab
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Live Web Research</span>
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('video')}
            className={`inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full text-xs font-semibold transition-all ${
              showVideoTab
                ? 'bg-slate-900 text-white'
                : 'text-slate-700 hover:text-slate-950'
            }`}
          >
            <Video className="w-3.5 h-3.5" />
            <span>Video Discovery</span>
            {videoResult && videoResult.videos.length > 0 && (
              <span className="font-mono text-[10px] opacity-80">({videoResult.videos.length})</span>
            )}
          </button>
        </div>
      </div>

      {/* ── TAB 1: LIVE WEB INTELLIGENCE ── */}
      {!showVideoTab && (
        <>
          <form onSubmit={handleSubmit} className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <label htmlFor="research-query" className="block text-xs font-medium text-slate-700 mb-1.5">
                Live Research Query (English or Hinglish)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Search className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="research-query"
                    type="text"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    disabled={halted || loading}
                    placeholder="e.g., Latest major tech launches this week, Delhi weather, or conflicting news check"
                    className="w-full glass-input rounded-full pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!query.trim() || loading || halted}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
                >
                  {loading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Globe className="w-4 h-4" />}
                  <span>{loading ? 'Searching Live Web...' : 'Run Live Research'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[11px] font-semibold text-slate-600">Live queries:</span>
              {LIVE_PRESETS.map((preset) => (
                <button
                  key={preset.label}
                  type="button"
                  disabled={loading || halted}
                  onClick={() => {
                    setQuery(preset.query);
                    setSavedNotice(false);
                    void onRunResearch(preset.query, focusNotes.trim());
                  }}
                  className="glass-control px-3 py-1 rounded-full text-[11px] font-medium text-slate-800 hover:text-sky-800 transition-colors"
                >
                  {preset.label}
                </button>
              ))}
            </div>

            <div>
              <label htmlFor="research-focus" className="block text-xs font-medium text-slate-700 mb-1.5">
                Focus Constraints (optional)
              </label>
              <input
                id="research-focus"
                type="text"
                value={focusNotes}
                onChange={(e) => setFocusNotes(e.target.value)}
                disabled={halted || loading}
                placeholder="e.g., Flag outdated claims, cross-check at least 3 independent sources, include publication dates"
                className="w-full glass-input rounded-xl px-3.5 py-2 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
              />
            </div>
          </form>

          {error && (
            <div
              className="border border-rose-500/35 bg-rose-500/12 rounded-xl p-4 flex items-start gap-3 text-xs text-rose-900"
              role="alert"
            >
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{error}</span>
            </div>
          )}

          {loading && (
            <div className="glass-surface rounded-2xl p-8 space-y-3">
              <div className="text-sm font-semibold text-sky-700">
                Querying Gemini Search Grounding + Live News RSS + Wikipedia + Open-Meteo...
              </div>
              <p className="text-xs text-slate-600">
                Cross-checking publication dates across independent sources, reading verified pages, and flagging any outdated or conflicting claims.
              </p>
            </div>
          )}

          {!loading && !result && !error && (
            <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-800">No active research brief</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Search any live topic to cross-check independent web sources, surface clickable links, and spot outdated or conflicting reporting.
              </p>
            </div>
          )}

          {!loading && result && (
            <div className="space-y-5">
              <div className="glass-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-2 text-slate-700">
                  <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                  <span className="font-semibold text-slate-900">Independent Providers:</span>
                  <span>{(result.providersUsed ?? ['Gemini Google Search']).join(' · ')}</span>
                </div>
                <div className="flex flex-wrap items-center gap-3 font-mono text-[11px] text-slate-600">
                  {result.cached && (
                    <span className="inline-flex items-center gap-1 text-sky-700 font-semibold">
                      <Database className="w-3.5 h-3.5" />
                      TTL Cache Hit
                    </span>
                  )}
                  {result.fallbackUsed && (
                    <span className="text-amber-700 font-semibold">Fallback Active</span>
                  )}
                  {(result.verifiedPagesCount ?? 0) > 0 && (
                    <span>{result.verifiedPagesCount} page(s) read</span>
                  )}
                  <span>{result.trace.durationMs} ms</span>
                </div>
              </div>

              {result.officialVsUnofficial && (
                <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="border border-emerald-500/35 bg-emerald-500/10 rounded-2xl p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-emerald-900">
                      <Scale className="w-4 h-4 text-emerald-700" />
                      <span>Official Status / Verified Announcements</span>
                    </div>
                    <p className="text-xs text-emerald-950 leading-relaxed">
                      {result.officialVsUnofficial.officialStatus}
                    </p>
                  </div>
                  <div className="border border-amber-500/35 bg-amber-500/10 rounded-2xl p-4 space-y-1.5">
                    <div className="flex items-center gap-2 text-xs font-semibold text-amber-900">
                      <AlertTriangle className="w-4 h-4 text-amber-700" />
                      <span>Unofficial Polls / Audience Estimates</span>
                    </div>
                    <p className="text-xs text-amber-950 leading-relaxed">
                      {result.officialVsUnofficial.unofficialSignals}
                    </p>
                  </div>
                </section>
              )}

              <div className="border border-amber-500/30 bg-amber-500/12 rounded-xl px-4 py-3 flex items-start gap-3 text-xs text-amber-950">
                <ShieldAlert className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
                <span>{result.limitations}</span>
              </div>

              <section className="glass-surface rounded-2xl p-6 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-900/[0.08] pb-4">
                  <div>
                    <h2 className="text-base font-semibold text-slate-900">Research Synthesis</h2>
                    <div className="text-xs text-slate-500 font-mono mt-0.5">
                      {result.trace.modelUsed} · {result.trace.durationMs} ms · {result.citations.length} validated source(s)
                    </div>
                  </div>
                  <button
                    type="button"
                    disabled={savedNotice}
                    onClick={() => void handleSave()}
                    className="glass-control inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full disabled:opacity-60 text-xs font-medium text-slate-800 hover:text-slate-950 transition-colors"
                  >
                    <Brain className="w-3.5 h-3.5 text-sky-600" />
                    <span>{savedNotice ? 'Saved to Memory Vault' : 'Save Brief to Memory'}</span>
                  </button>
                </div>

                <div className="text-sm text-slate-800 leading-relaxed whitespace-pre-wrap">
                  {result.summary}
                </div>
              </section>

              <section className="glass-surface rounded-2xl p-6 space-y-3">
                <h3 className="text-sm font-semibold text-slate-900">
                  Validated External Citations ({result.citations.length})
                </h3>
                {result.citations.length === 0 ? (
                  <p className="text-xs text-slate-500">
                    No external web links were returned for this query.
                  </p>
                ) : (
                  <div className="divide-y divide-slate-900/[0.08]">
                    {result.citations.map((cite) => (
                      <a
                        key={cite.url}
                        href={cite.url}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="py-3 flex items-center justify-between gap-4 hover:text-sky-700 transition-colors group"
                      >
                        <div className="min-w-0">
                          <div className="text-sm font-medium text-slate-900 group-hover:text-sky-700 truncate">
                            {cite.title}
                          </div>
                          <div className="text-xs font-mono text-slate-500 truncate mt-0.5">
                            {cite.domain} · Verified external link
                          </div>
                        </div>
                        <ExternalLink className="w-4 h-4 text-slate-400 group-hover:text-sky-600 shrink-0" />
                      </a>
                    ))}
                  </div>
                )}
              </section>
            </div>
          )}
        </>
      )}

      {/* ── TAB 2: VIDEO DISCOVERY & PLAYBACK ── */}
      {showVideoTab && (
        <>
          <form onSubmit={handleVideoSubmit} className="glass-surface rounded-2xl p-5 space-y-4">
            <div>
              <label htmlFor="video-query" className="block text-xs font-medium text-slate-700 mb-1.5">
                Live Video Discovery (Every YouTube result is live-verified via YouTube oEmbed)
              </label>
              <div className="flex flex-col sm:flex-row gap-2.5">
                <div className="relative flex-1">
                  <Video className="w-4 h-4 text-slate-400 absolute left-4 top-1/2 -translate-y-1/2" />
                  <input
                    id="video-query"
                    type="text"
                    value={videoQuery}
                    onChange={(e) => setVideoQuery(e.target.value)}
                    disabled={halted || videoLoading}
                    placeholder="e.g., Find the best beginner Python tutorial, or today's technology news videos"
                    className="w-full glass-input rounded-full pl-11 pr-4 py-2.5 text-sm text-slate-900 placeholder:text-slate-400 focus:outline-none disabled:opacity-50"
                  />
                </div>
                <button
                  type="submit"
                  disabled={!videoQuery.trim() || videoLoading || halted}
                  className="inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-full bg-slate-900 hover:bg-slate-800 disabled:opacity-40 text-white font-semibold text-sm transition-colors whitespace-nowrap shrink-0"
                >
                  {videoLoading ? <Loader2 className="w-4 h-4 animate-spin" /> : <Search className="w-4 h-4" />}
                  <span>{videoLoading ? 'Searching Videos...' : 'Find Videos'}</span>
                </button>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-semibold text-slate-600">Try:</span>
                {VIDEO_PRESETS.map((preset) => (
                  <button
                    key={preset.label}
                    type="button"
                    disabled={videoLoading || halted}
                    onClick={() => {
                      setVideoQuery(preset.query);
                      setPlaybackNotice(null);
                      void onSearchVideos(preset.query);
                    }}
                    className="glass-control px-3 py-1 rounded-full text-[11px] font-medium text-slate-800 hover:text-sky-800 transition-colors"
                  >
                    {preset.label}
                  </button>
                ))}
              </div>

              <div className="flex items-center gap-1.5 text-xs">
                <span className="text-slate-600">Target Mac Browser:</span>
                <select
                  value={targetBrowser}
                  onChange={(e) => setTargetBrowser(e.target.value as 'Google Chrome' | 'Safari' | 'Arc')}
                  className="glass-input rounded-full px-3 py-1 text-xs font-medium text-slate-900 focus:outline-none"
                >
                  <option value="Google Chrome">Google Chrome</option>
                  <option value="Safari">Safari</option>
                  <option value="Arc">Arc</option>
                </select>
              </div>
            </div>
          </form>

          {/* Direct Mac Browser Playback Control Bar */}
          <div className="glass-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-center gap-2 text-xs text-slate-700">
              <span
                className={`w-2 h-2 rounded-full ${macOnline ? 'bg-emerald-400' : 'bg-amber-400'}`}
              />
              <span className="font-semibold text-slate-900">Mac Browser Playback ({targetBrowser})</span>
              <span className="text-slate-500">
                {macOnline ? 'Ready — voice or click controls below' : 'Connect Mac Bridge for remote pause/resume'}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={halted || !macOnline}
                onClick={() => void handleMediaAction('back')}
                className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 disabled:opacity-40"
              >
                <Rewind className="w-3.5 h-3.5" />
                <span>-10s</span>
              </button>
              <button
                type="button"
                disabled={halted || !macOnline}
                onClick={() => void handleMediaAction('play_pause')}
                className="inline-flex items-center gap-1.5 px-4 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold disabled:opacity-40"
              >
                <Play className="w-3.5 h-3.5" />
                <span>Pause / Resume</span>
              </button>
              <button
                type="button"
                disabled={halted || !macOnline}
                onClick={() => void handleMediaAction('forward')}
                className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 disabled:opacity-40"
              >
                <FastForward className="w-3.5 h-3.5" />
                <span>+10s</span>
              </button>
              <button
                type="button"
                disabled={halted || !macOnline}
                onClick={() => void handleMediaAction('mute')}
                className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800 disabled:opacity-40"
              >
                <VolumeX className="w-3.5 h-3.5" />
                <span>Mute</span>
              </button>
            </div>
          </div>

          {playbackNotice && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-800">
              {playbackNotice}
            </div>
          )}

          {videoError && (
            <div className="border border-rose-500/35 bg-rose-500/12 rounded-xl p-4 flex items-start gap-3 text-xs text-rose-900">
              <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
              <span>{videoError}</span>
            </div>
          )}

          {videoLoading && (
            <div className="glass-surface rounded-2xl p-8 space-y-2">
              <div className="text-sm font-semibold text-sky-700">
                Discovering & verifying live videos via YouTube + Gemini Search...
              </div>
              <p className="text-xs text-slate-600">
                Verifying each video URL through YouTube oEmbed so no broken or invented links appear.
              </p>
            </div>
          )}

          {!videoLoading && videoResult && (
            <div className="space-y-4">
              <div className="glass-surface rounded-2xl px-4 py-3 flex flex-wrap items-center justify-between gap-2 text-xs">
                <div className="text-slate-800">{videoResult.summary}</div>
                <span className="font-mono text-[11px] text-slate-500 shrink-0">
                  {videoResult.videos.length} verified · {videoResult.durationMs} ms
                </span>
              </div>

              <div className="border border-amber-500/25 bg-amber-500/10 rounded-xl px-4 py-2.5 text-xs text-amber-900">
                {videoResult.limitations}
              </div>

              {videoResult.videos.length === 0 ? (
                <div className="glass-surface rounded-2xl p-10 text-center text-xs text-slate-500">
                  No verified videos were returned for this query. Try refining your keywords.
                </div>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {videoResult.videos.map((vid) => (
                    <article
                      key={vid.url}
                      className="glass-surface rounded-2xl overflow-hidden flex flex-col justify-between"
                    >
                      <div>
                        {vid.thumbnailUrl && (
                          <div className="aspect-video w-full bg-black/50 overflow-hidden relative">
                            <img
                              src={vid.thumbnailUrl}
                              alt={vid.title}
                              className="w-full h-full object-cover"
                              loading="lazy"
                            />
                          </div>
                        )}
                        <div className="p-4 space-y-1.5">
                          <h3 className="text-sm font-semibold text-slate-950 line-clamp-2">
                            {vid.title}
                          </h3>
                          <div className="text-xs text-slate-600 flex items-center gap-2">
                            <span>{vid.channel}</span>
                            {vid.verified && (
                              <span className="inline-flex items-center gap-1 text-[11px] text-emerald-600 font-medium">
                                <CheckCircle2 className="w-3 h-3" />
                                Verified
                              </span>
                            )}
                          </div>
                        </div>
                      </div>

                      <div className="px-4 pb-4 flex flex-wrap items-center gap-2">
                        <button
                          type="button"
                          disabled={halted}
                          onClick={async () => {
                            await onOpenVideoInBrowser(vid, targetBrowser);
                            setPlaybackNotice(
                              macOnline
                                ? `Opened "${vid.title}" in ${targetBrowser} on your Mac.`
                                : `Opened "${vid.title}" in your current browser.`,
                            );
                          }}
                          className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-full bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
                        >
                          <Play className="w-3.5 h-3.5" />
                          <span>{macOnline ? `Open in ${targetBrowser}` : 'Open Video'}</span>
                        </button>
                        <a
                          href={vid.url}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="glass-control inline-flex items-center gap-1 px-3 py-1.5 rounded-full text-xs font-medium text-slate-800"
                        >
                          <ExternalLink className="w-3.5 h-3.5" />
                          <span>Source Link</span>
                        </a>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </div>
          )}

          {!videoLoading && !videoResult && !videoError && (
            <div className="glass-surface rounded-2xl p-12 text-center space-y-2">
              <div className="text-sm font-semibold text-slate-800">Discover & play real videos</div>
              <p className="text-xs text-slate-500 max-w-md mx-auto">
                Ask by voice (&ldquo;Find the best beginner Python tutorial&rdquo; or &ldquo;Open this video in Chrome&rdquo;) or search above to find live-verified YouTube videos.
              </p>
            </div>
          )}
        </>
      )}
    </div>
  );
}
