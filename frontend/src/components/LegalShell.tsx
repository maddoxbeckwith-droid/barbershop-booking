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
  title, updated, intro, children,
}: {
  title: string;
  updated: string;
  intro?: React.ReactNode;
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
          <Link to="/" className="font-display text-xl text-chalk">
            FLO<span className="text-brass">BOOKIT</span>
          </Link>
          <nav className="flex gap-5 text-sm text-chalk/70">
            <Link to="/support" className="hover:text-chalk">Support</Link>
            <Link to="/owner/login" className="hover:text-chalk">Log in</Link>
          </nav>
        </div>
      </header>

      <main className="px-6 py-12 sm:py-16">
        <div className="mx-auto w-full max-w-2xl">
          <p className="eyebrow">Legal</p>
          <h1 className="mt-2">{title}</h1>
          <p className="mt-3 text-sm text-steel-light">Last updated {updated}</p>
          {intro && <div className="lede mt-6">{intro}</div>}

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
      <h2 className="flex items-baseline gap-3 text-2xl">
        <span className="font-mono text-base text-brass">{n}.</span>
        <a href={`#${id}`} className="hover:text-brass-dark">{title}</a>
      </h2>
      <div className="mt-3 space-y-3 leading-relaxed text-steel [&_a]:text-ink [&_a]:underline [&_a]:underline-offset-4 [&_li]:ml-1 [&_strong]:text-ink [&_ul]:list-disc [&_ul]:space-y-1.5 [&_ul]:pl-5">
        {children}
      </div>
    </section>
  );
}
