import { useEffect, useState, useCallback } from 'react';
import { api } from '../lib/api';
import type { Service } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { money, duration } from '../lib/format';
import { Spinner, Empty, Field, Modal, ErrorNote } from '../components/ui';

const blank = { name: '', description: '', durationMinutes: 30, price: '' };

/**
 * Fixed here:
 *  - `load()` and `remove()` had no catch, so a failure left a
 *    permanent spinner or silently did nothing.
 *  - `Service` was imported as a value (`import { api, Service }`).
 *    That only works because esbuild happens to drop it; `import type`
 *    makes the intent explicit and cannot break.
 *  - Price "25.5" became 2550 correctly but "£25" or "25," produced NaN
 *    and posted `price_pence: null`, which the DB rejected with a raw
 *    constraint error. Parsed and validated now.
 *  - Deleting a service asked for no confirmation.
 *
 * NEEDS TESTING: add a service at £25.50 / 45 min, confirm it appears
 * on the public price list at "£25.50" and produces 45-minute slots.
 */
export default function ServicesManager() {
  const { token } = useOwnerAuth();
  const [services, setServices] = useState<Service[] | null>(null);
  const [editing, setEditing] = useState<Service | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const load = useCallback(() => {
    api<{ services: Service[] }>('/api/owner/services', { token })
      .then((d) => setServices(d.services))
      .catch((e: Error) => { setServices([]); setError(e.message); });
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const open = (s: Service | null) => {
    setError(null);
    setConfirmDelete(false);
    if (s) {
      setCreating(false);
      setEditing(s);
      setForm({
        name: s.name, description: s.description ?? '',
        durationMinutes: s.duration_minutes,
        price: (s.price_pence / 100).toFixed(2),
      });
    } else { setEditing(null); setCreating(true); setForm(blank); }
  };

  const close = () => { setEditing(null); setCreating(false); setConfirmDelete(false); setError(null); };

  // Pounds in the form, pence over the wire. Round once, here.
  // Strips a stray "£" or comma so a typo doesn't become NaN.
  const parsePrice = (v: string): number | null => {
    const n = parseFloat(v.replace(/[£,\s]/g, ''));
    if (!Number.isFinite(n) || n < 0) return null;
    return Math.round(n * 100);
  };

  const save = async () => {
    setError(null);
    const pricePence = parsePrice(form.price);
    if (pricePence === null) { setError('Enter a price like 25 or 25.50'); return; }
    const mins = Number(form.durationMinutes);
    if (!Number.isFinite(mins) || mins <= 0) { setError('Enter how many minutes it takes'); return; }

    setSaving(true);
    try {
      if (editing) {
        await api(`/api/owner/services/${editing.id}`, {
          method: 'PATCH', token,
          body: { name: form.name.trim(), description: form.description,
                  duration_minutes: mins, price_pence: pricePence },
        });
      } else {
        await api('/api/owner/services', {
          method: 'POST', token,
          body: { name: form.name.trim(), description: form.description,
                  durationMinutes: mins, pricePence },
        });
      }
      close(); load();
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  const remove = async (s: Service) => {
    setError(null);
    try {
      await api(`/api/owner/services/${s.id}`, { method: 'DELETE', token });
      close(); load();
    } catch (e) { setError((e as Error).message); }
  };

  return (
    <div className="max-w-2xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl sm:text-4xl">Price list</h1>
        <button onClick={() => open(null)} className="btn-primary py-2 text-sm">Add a service</button>
      </div>

      {error && !editing && !creating && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-8">
        {!services ? <Spinner /> : services.length === 0 ? (
          <Empty title="No services yet. Add one so customers know what they're booking." />
        ) : (
          <div className="card divide-y divide-steel/15">
            {services.map((s) => (
              <button key={s.id} onClick={() => open(s)}
                className="flex w-full items-center justify-between gap-4 px-4 py-3 text-left hover:bg-chalk">
                <span className="min-w-0">
                  <span className="block truncate font-medium">{s.name}</span>
                  <span className="block font-mono text-xs text-steel">{duration(s.duration_minutes)}</span>
                </span>
                <span className="shrink-0 font-display text-xl">{money(s.price_pence)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {(editing || creating) && (
        <Modal title={editing ? editing.name : 'Add a service'} onClose={close}>
          <div className="space-y-4">
            {error && <ErrorNote>{error}</ErrorNote>}

            <Field label="Name">
              <input className="field" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description" hint="Optional — shown under the name on your price list.">
              <input className="field" value={form.description}
                onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="How long" hint="Minutes. This sets the slot length.">
                <input type="number" min={5} step={5} inputMode="numeric" className="field"
                  value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
              </Field>
              <Field label="Price" hint="Pounds, e.g. 25.00">
                <input type="number" min={0} step="0.50" inputMode="decimal" className="field"
                  value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={save} disabled={!form.name.trim() || saving} className="btn-primary flex-1">
                {saving ? 'Saving…' : 'Save'}
              </button>
              {editing && !confirmDelete && (
                <button onClick={() => setConfirmDelete(true)} className="btn-ghost text-signal">Remove</button>
              )}
            </div>

            {editing && confirmDelete && (
              <div className="border border-steel/30 p-4">
                <p className="text-sm">
                  Remove "{editing.name}"? Existing bookings keep their price and name —
                  it just stops being bookable.
                </p>
                <div className="mt-3 flex gap-2">
                  <button onClick={() => remove(editing)} className="btn-primary py-2 text-sm">Yes, remove it</button>
                  <button onClick={() => setConfirmDelete(false)} className="btn-ghost py-2 text-sm">Keep it</button>
                </div>
              </div>
            )}
          </div>
        </Modal>
      )}
    </div>
  );
}
