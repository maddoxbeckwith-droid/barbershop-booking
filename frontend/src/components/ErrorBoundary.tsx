import { Component, ErrorInfo, ReactNode } from 'react';

/**
 * WHY THIS EXISTS.
 *
 * Every "blank page" in this app so far has been the same thing: one
 * component throws during render, React unmounts the entire tree, and
 * you get a white screen with the real error buried in the console.
 * (The owner calendar crashed exactly this way — see BookingsCalendar.)
 *
 * A boundary turns that into a readable message plus the error text, so
 * the next failure takes ten seconds to diagnose instead of an hour.
 */
type State = { error: Error | null };

export default class ErrorBoundary extends Component<{ children: ReactNode }, State> {
  state: State = { error: null };

  static getDerivedStateFromError(error: Error): State {
    return { error };
  }

  componentDidCatch(error: Error, info: ErrorInfo) {
    // Kept as console.error on purpose — this is what you screenshot.
    console.error('Unhandled render error:', error, info.componentStack);
  }

  render() {
    if (!this.state.error) return this.props.children;

    return (
      <div className="mx-auto max-w-lg px-6 py-16">
        <div className="border-l-2 border-signal bg-white p-6">
          <p className="label">Something broke</p>
          <h1 className="mt-2 font-display text-3xl">This screen didn't load</h1>
          <p className="mt-3 text-sm text-steel">
            The rest of the app is fine. Reloading usually clears it.
          </p>
          <pre className="mt-4 overflow-x-auto bg-chalk p-3 font-mono text-xs text-ink">
            {this.state.error.message}
          </pre>
          <button onClick={() => window.location.reload()} className="btn-primary mt-4">
            Reload
          </button>
        </div>
      </div>
    );
  }
}
