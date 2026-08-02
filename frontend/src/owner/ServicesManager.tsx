import { useEffect, useState } from 'react';
import { api, Service } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { money, duration } from '../lib/format';
import { Spinner, Empty, Field, Modal, ErrorNote } from '../components/ui';

const blank = { name: '', description: '', durationMinutes: 30, price: '' };

export default function ServicesManager() {
  const { token } = useOwnerAuth();
  const [services, setServices] = useState<Service[] | null>(null);
  const [editing, setEditing] = useState<Service | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(blank);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<{ services: Service[] }>('/api/owner/services', { token }).then((d) => setServices(d.services));
  useEffect(() => { load(); }, [token]);

  const open = (s: Service | null) => {
    setError(null);
    if (s) {
      setEditing(s);
      setForm({
        name: s.name, description: s.description ?? '',
        durationMinutes: s.duration_minutes,
        price: (s.price_pence / 100).toFixed(2),
      });
    } else { setCreating(true); setForm(blank); }
  };

  const save = async () => {
    setError(null);
    // Pounds in the form, pence over the wire. Round once, here.
    const pricePence = Math.round(parseFloat(form.price || '0') * 100);
    try {
      if (editing) {
        await api(`/api/owner/services/${editing.id}`, {
          method: 'PATCH', token,
          body: { name: form.name, description: form.description,
                  duration_minutes: Number(form.durationMinutes), price_pence: pricePence },
        });
      } else {
        await api('/api/owner/services', {
          method: 'POST', token,
          body: { name: form.name, description: form.description,
                  durationMinutes: Number(form.durationMinutes), pricePence },
        });
      }
      setEditing(null); setCreating(false); load();
    } catch (e) { setError((e as Error).message); }
  };

  const remove = async (s: Service) => {
    await api(`/api/owner/services/${s.id}`, { method: 'DELETE', token });
    setEditing(null); load();
  };

  return (
    <div className="max-w-2xl">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-4xl">Price list</h1>
        <button onClick={() => open(null)} className="btn-primary py-2 text-sm">Add a service</button>
      </div>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-8">
        {!services ? <Spinner /> : services.length === 0 ? (
          <Empty title="No services yet. Add one so customers know what they're booking." />
        ) : (
          <div className="card divide-y divide-steel/15">
            {services.map((s) => (
              <button key={s.id} onClick={() => open(s)} className="flex w-full items-center justify-between px-4 py-3 text-left hover:bg-chalk">
                <span>
                  <span className="font-medium">{s.name}</span>
                  <span className="block font-mono text-xs text-steel">{duration(s.duration_minutes)}</span>
                </span>
                <span className="font-display text-xl">{money(s.price_pence)}</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {(editing || creating) && (
        <Modal title={editing ? editing.name : 'Add a service'} onClose={() => { setEditing(null); setCreating(false); }}>
          <div className="space-y-4">
            <Field label="Name">
              <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Description" hint="Optional — shown under the name on your price list.">
              <input className="field" value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
            </Field>
            <div className="grid grid-cols-2 gap-4">
              <Field label="How long" hint="Minutes. This sets the slot length.">
                <input type="number" min={5} step={5} className="field" value={form.durationMinutes}
                  onChange={(e) => setForm({ ...form, durationMinutes: Number(e.target.value) })} />
              </Field>
              <Field label="Price" hint="Pounds, e.g. 25.00">
                <input type="number" min={0} step="0.50" className="field" value={form.price}
                  onChange={(e) => setForm({ ...form, price: e.target.value })} />
              </Field>
            </div>
            <div className="flex gap-2 pt-2">
              <button onClick={save} disabled={!form.name.trim()} className="btn-primary flex-1">Save</button>
              {editing && <button onClick={() => remove(editing)} className="btn-ghost text-signal">Remove</button>}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
