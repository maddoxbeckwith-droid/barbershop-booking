import { useEffect } from 'react';
import { Link } from 'react-router-dom';
import Footer from './Footer';

/**
 * Shared shell for Terms, Privacy and Support.
 *
 * Legal text is only useful if it can be read. Measure is capped at
 * ~68 characters, headings are numbered and linkable, and the whole
 * thing is one column at every width — a two-column privacy policy is
 * unreadable on a phone and nobody has ever wanted one.
 */
export default function LegalShell({
  title, updated, intro, contents, children,
}: {
  title: string;
  updated: string;
  intro?: React.ReactNode;
  /** Clause titles in order. Renders a numbered table of contents. */
  contents?: string[];
  children: React.ReactNode;
}) {
  useEffect(() => {
    document.title = `${title} — FLOBOOKIT`;
    window.scrollTo(0, 0);
  }, [title]);

  return (
    <div className="min-h-screen bg-white">
      <header className="border-b border-steel/15 bg-ink px-6 py-4">
        <div className="container-page flex items-center justify-between gap-4">
          <Link to="/" className="font-display text-xl text-cream">
            FLO<span className="text-brass">BOOKIT</span>
          </Link>
          <nav className="flex gap-5 text-sm text-cream/70">
            <Link to="/support" className="hover:text-cream">Support</Link>
            <Link to="/owner/login" className="hover:text-cream">Log in</Link>
          </nav>
        </div>
      </header>

      <main className="px-6 py-12 sm:py-16">
        <div className="mx-auto w-full max-w-2xl">
          <p className="eyebrow">Legal</p>
          <h1 className="mt-2">{title}</h1>
          <p className="mt-3 text-sm text-steel-light">Last updated {updated}</p>
          {intro && <div className="lede mt-6">{intro}</div>}

          {/* TABLE OF CONTENTS.
              Numbered here because these documents genuinely ARE a
              numbered sequence — clause 5 is a thing you cite. That is
              the test for whether numbering carries information or just
              decorates, and legal text is one of the few places it
              passes. Same ruled-row treatment as the rest of the
              platform, so it reads as one object family. */}
          {contents && contents.length > 0 && (
            <nav aria-label="Contents" className="card mt-8 px-5 py-2">
              <p className="label border-b border-steel/15 py-3">Contents</p>
              <ol className="price-list">
                {contents.map((c, i) => (
                  <li key={c}>
                    <a
                      href={`#clause-${i + 1}`}
                      className="price-row-interactive w-full text-left text-[15px]"
                    >
                      <span className="price-label flex min-w-0 items-baseline gap-3">
                        <span className="font-mono text-[13px] tabular-nums text-brass">
                          {String(i + 1).padStart(2, '0')}
                        </span>
                        <span className="truncate">{c}</span>
                      </span>
                      <span className="shrink-0 text-steel-light" aria-hidden="true">→</span>
                    </a>
                  </li>
                ))}
              </ol>
            </nav>
          )}

          <div className="mt-10 space-y-10">{children}</div>

          <div className="mt-16 flex flex-wrap gap-3 border-t border-steel/15 pt-8">
            <Link to="/terms-and-conditions" className="btn-ghost py-2 text-sm">Terms</Link>
            <Link to="/privacy-policy" className="btn-ghost py-2 text-sm">Privacy</Link>
            <Link to="/support" className="btn-ghost py-2 text-sm">Support</Link>
          </div>
        </div>
      </main>

      <Footer compact />
    </div>
  );
}

/** Numbered section with a stable anchor, so clauses can be linked to. */
export function Clause({
  n, title, children,
}: { n: number; title: string; children: React.ReactNode }) {
  const id = `clause-${n}`;
  return (
    <section id={id} className="scroll-mt-24">
      <h2 className="h-section flex items-baseline gap-3">
        <span className="font-mono text-base text-brass">{n}.</span>
        <a href={`#${id}`} className="hover:text-brass-dark">{title}</a>
      </h2>
      <div className="mt-3 space-y-3 leading-relaxed text-steel [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4 [&_li]:ml-1 [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
