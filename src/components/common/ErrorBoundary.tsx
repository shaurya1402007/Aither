import React from 'react';
import { AlertTriangle, RotateCcw } from 'lucide-react';

interface State {
  hasError: boolean;
  message: string;
  detail: string | null;
}

export class ErrorBoundary extends React.Component<{ children: React.ReactNode }, State> {
  constructor(props: { children: React.ReactNode }) {
    super(props);
    this.state = { hasError: false, message: '', detail: null };
  }

  static getDerivedStateFromError(error: Error): State {
    let message = error.message || 'An unexpected interface error occurred.';
    let detail: string | null = null;
    try {
      const parsed = JSON.parse(error.message) as { error?: string; operationType?: string; path?: string };
      if (parsed.error && parsed.operationType) {
        message = `Storage permission or sync error during ${parsed.operationType} on ${parsed.path ?? 'workspace'}.`;
        detail = parsed.error;
      }
    } catch {
      // Plain error message
    }
    return { hasError: true, message, detail };
  }

  componentDidCatch(error: Error, info: React.ErrorInfo): void {
    console.error('AETHER ErrorBoundary caught:', error, info.componentStack);
  }

  render() {
    if (!this.state.hasError) {
      return this.props.children;
    }

    return (
      <div className="min-h-screen aether-spatial-bg text-slate-900 flex items-center justify-center p-6">
        <div className="max-w-lg w-full glass-modal rounded-3xl p-8 space-y-5">
          <div className="flex items-center gap-3 text-rose-600">
            <AlertTriangle className="w-5 h-5 shrink-0" />
            <h1 className="text-lg font-semibold text-slate-900">AETHER Recovery State</h1>
          </div>
          <p className="text-sm text-slate-700 leading-relaxed">{this.state.message}</p>
          {this.state.detail && (
            <pre className="text-xs font-mono text-slate-700 bg-white/75 border border-slate-900/[0.10] rounded-xl p-3 overflow-x-auto whitespace-pre-wrap">
              {this.state.detail}
            </pre>
          )}
          <div className="flex items-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => this.setState({ hasError: false, message: '', detail: null })}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-full bg-slate-900 text-white hover:bg-slate-800 text-sm font-medium transition-colors"
            >
              <RotateCcw className="w-4 h-4" />
              Reset View
            </button>
            <button
              type="button"
              onClick={() => window.location.reload()}
              className="glass-control px-4 py-2 rounded-full text-slate-700 hover:text-slate-950 text-sm font-medium transition-colors"
            >
              Reload Workspace
            </button>
          </div>
        </div>
      </div>
    );
  }
}
