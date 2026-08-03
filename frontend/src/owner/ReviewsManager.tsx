import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import type { CustomReview } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { dayjs } from '../lib/format';
import { Spinner, Empty, Field, ErrorNote } from '../components/ui';

/**
 * MANAGE REVIEWS
 *
 * Rendered as a section inside Shop details. Add, edit, delete, and
 * hide-without-deleting. Everything appears in the carousel on the
 * public page in the order shown here.
 *
 * Two decisions worth flagging:
 *  - The star selector is five real <button>s, not a <select>. Picking
 *    a rating is the one thing on this form that should take zero
 *    thought, and a dropdown of "1,2,3,4,5" is slower than clicking a
 *    star on every device.
 *  - The character counter turns amber over 200 and red over 400. The
 *    brief asks for 100-200 characters; the server hard-limits at 400.
 *    Longer than that and the carousel card either clips the text or
 *    grows taller than the two beside it.
 *
 * NEEDS TESTING: add 3 reviews, edit one, delete one, unpublish one.
 * Reload the public page after each and confirm the carousel matches.
 */

const EMPTY = { author: '', rating: 5, text: '', reviewedOn: '' };

export default function ReviewsManager({ onChange }: { onChange?: () => void }) {
  const { token } = useOwnerAuth();
  const [reviews, setReviews] = useState<CustomReview[] | null>(null);
  const [form, setForm] = useState(EMPTY);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmId, setConfirmId] = useState<string | null>(null);

  const load = useCallback(() => {
    api<{ reviews: CustomReview[] }>('/api/owner/reviews', { token })
      .then((d) => setReviews(d.reviews))
      .catch((e: Error) => { setReviews([]); setError(e.message); });
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const reset = () => { setForm(EMPTY); setEditingId(null); setError(null); };

  const startEdit = (r: CustomReview) => {
    setEditingId(r.id);
    setForm({
      author: r.author,
      rating: r.rating,
      text: r.text,
      reviewedOn: r.reviewed_on ? dayjs(r.reviewed_on).format('YYYY-MM-DD') : '',
    });
    setError(null);
    // The form is above the list; jump to it so an edit on a long list
    // doesn't look like nothing happened.
    document.getElementById('review-form')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  };

  const chars = form.text.trim().length;
  const tooShort = chars > 0 && chars < 10;
  const tooLong = chars > 400;
  const canSave = !saving && form.author.trim().length > 0 && chars >= 10 && !tooLong;

  const save = async () => {
    if (!canSave) return;
    setSaving(true);
    setError(null);
    const body = {
      author: form.author.trim(),
      rating: form.rating,
      text: form.text.trim(),
      reviewedOn: form.reviewedOn || null,
    };
    try {
      if (editingId) {
        await api(`/api/owner/reviews/${editingId}`, { method: 'PUT', token, body });
      } else {
        await api('/api/owner/reviews', { method: 'POST', token, body });
      }
      reset();
      load();
      onChange?.();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (id: string) => {
    setError(null);
    // Optimistic: the row disappears immediately, and comes back if the
    // request fails. Waiting on a round trip to delete one row feels broken.
    const before = reviews;
    setReviews((rs) => (rs ? rs.filter((r) => r.id !== id) : rs));
    setConfirmId(null);
    try {
      await api(`/api/owner/reviews/${id}`, { method: 'DELETE', token });
      if (editingId === id) reset();
      onChange?.();
    } catch (e) {
      setReviews(before ?? null);
      setError((e as Error).message);
    }
  };

  const togglePublished = async (r: CustomReview) => {
    setError(null);
    try {
      await api(`/api/owner/reviews/${r.id}`, {
        method: 'PUT', token, body: { isPublished: !r.is_published },
      });
      load();
      onChange?.();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <section>
      <h2>Reviews</h2>
      <p className="lede mt-2">
        These show as a carousel on your website. Type in what customers have
        told you, or copy them from Google or Instagram.
      </p>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      {/* ---------------- ADD / EDIT FORM ---------------- */}
      <div id="review-form" className="card mt-6 p-5">
        <p className="label">{editingId ? 'Edit review' : 'Add a review'}</p>

        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          <Field label="Customer name">
            <input
              className="field"
              value={form.author}
              maxLength={80}
              placeholder="Dave M."
              onChange={(e) => setForm({ ...form, author: e.target.value })}
            />
          </Field>

          <Field label="When" hint="Optional. Shown under their name.">
            <input
              type="date"
              className="field"
              value={form.reviewedOn}
              max={dayjs().format('YYYY-MM-DD')}
              onChange={(e) => setForm({ ...form, reviewedOn: e.target.value })}
            />
          </Field>
        </div>

        {/* ---- star picker ---- */}
        <div className="mt-4">
          <span className="label mb-1.5 block">Rating</span>
          <div className="flex items-center gap-1" role="radiogroup" aria-label="Rating">
            {[1, 2, 3, 4, 5].map((n) => (
              <button
                key={n}
                type="button"
                role="radio"
                aria-checked={form.rating === n}
                aria-label={`${n} star${n > 1 ? 's' : ''}`}
                onClick={() => setForm({ ...form, rating: n })}
                className={`flex h-11 w-11 items-center justify-center rounded-lg text-2xl transition-all duration-200 hover:bg-brass/10 ${
                  n <= form.rating ? 'text-brass' : 'text-steel/25'
                }`}
              >
                ★
              </button>
            ))}
            <span className="ml-2 text-sm text-steel">{form.rating} of 5</span>
          </div>
        </div>

        <div className="mt-4">
          <span className="label mb-1.5 block">What they said</span>
          <textarea
            className={`field ${tooLong || tooShort ? 'field-error' : ''}`}
            rows={3}
            value={form.text}
            placeholder="Best fade I've had in years — in and out in half an hour."
            onChange={(e) => setForm({ ...form, text: e.target.value })}
          />
          <span
            className={`mt-1.5 block text-[13px] ${
              tooLong ? 'text-signal' : chars > 200 ? 'text-brass-dark' : 'text-steel'
            }`}
          >
            {chars} characters
            {chars === 0 && ' · aim for 100–200'}
            {tooShort && ' · too short, write at least 10'}
            {chars >= 10 && chars <= 200 && ' · good length'}
            {chars > 200 && chars <= 400 && ' · getting long, the card will clip it'}
            {tooLong && ' · too long, maximum 400'}
          </span>
        </div>

        <div className="mt-5 flex flex-wrap gap-2">
          <button onClick={save} disabled={!canSave} className="btn-primary">
            {saving ? 'Saving…' : editingId ? 'Save changes' : 'Add review'}
          </button>
          {editingId && (
            <button onClick={reset} className="btn-ghost">Cancel</button>
          )}
        </div>
      </div>

      {/* ---------------- LIST ---------------- */}
      <div className="mt-8">
        {!reviews ? <Spinner /> : reviews.length === 0 ? (
          <Empty title="No reviews yet. Add one above and it appears on your website straight away." />
        ) : (
          <div className="space-y-3">
            {reviews.map((r) => (
              <div
                key={r.id}
                className={`card p-4 ${!r.is_published ? 'opacity-60' : ''} ${editingId === r.id ? 'border-brass' : ''}`}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="flex flex-wrap items-center gap-2">
                      <span className="font-medium">{r.author}</span>
                      <span className="text-brass" aria-label={`${r.rating} out of 5`}>
                        {'★★★★★'.slice(0, r.rating)}
                        <span className="text-brass/25">{'★★★★★'.slice(r.rating)}</span>
                      </span>
                      {!r.is_published && <span className="badge-danger">Hidden</span>}
                    </p>
                    {r.reviewed_on && (
                      <p className="mt-0.5 text-[13px] text-steel-light">
                        {dayjs(r.reviewed_on).format('MMMM YYYY')}
                      </p>
                    )}
                  </div>

                  <div className="flex shrink-0 flex-wrap gap-2">
                    <button onClick={() => startEdit(r)} className="btn-ghost min-h-[36px] px-3 py-1.5 text-sm">
                      Edit
                    </button>
                    <button
                      onClick={() => togglePublished(r)}
                      className="btn-ghost min-h-[36px] px-3 py-1.5 text-sm"
                    >
                      {r.is_published ? 'Hide' : 'Show'}
                    </button>
                    <button
                      onClick={() => setConfirmId(confirmId === r.id ? null : r.id)}
                      className="btn-ghost min-h-[36px] px-3 py-1.5 text-sm text-signal hover:border-signal"
                    >
                      Delete
                    </button>
                  </div>
                </div>

                <p className="mt-3 font-serif italic leading-relaxed text-steel">
                  &ldquo;{r.text}&rdquo;
                </p>

                {confirmId === r.id && (
                  <div className="mt-3 rounded-lg border border-signal/30 bg-signal-light p-3">
                    <p className="text-sm">Delete this review? It can't be undone.</p>
                    <div className="mt-3 flex gap-2">
                      <button onClick={() => remove(r.id)} className="btn-danger min-h-[36px] px-3 py-1.5 text-sm">
                        Yes, delete
                      </button>
                      <button onClick={() => setConfirmId(null)} className="btn-ghost min-h-[36px] px-3 py-1.5 text-sm">
                        Keep it
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </div>
    </section>
  );
}
