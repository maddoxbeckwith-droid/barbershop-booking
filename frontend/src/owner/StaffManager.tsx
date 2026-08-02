import { useEffect, useState } from 'react';
import { api } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { DAY_NAMES } from '../lib/format';
import { Spinner, Empty, Field, Modal, ErrorNote } from '../components/ui';

type Avail = { dayOfWeek: number; startTime: string; endTime: string };
type StaffRow = {
  id: string; name: string; bio: string | null; photo_url: string | null;
  email: string | null; phone: string | null; availability: Avail[];
};

const blank = { name: '', bio: '', photoUrl: '', email: '', phone: '' };

export default function StaffManager() {
  const { token } = useOwnerAuth();
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(blank);
  const [rota, setRota] = useState<Avail[]>([]);
  const [error, setError] = useState<string | null>(null);

  const load = () =>
    api<{ staff: StaffRow[] }>('/api/owner/staff', { token }).then((d) => setStaff(d.staff));
  useEffect(() => { load(); }, [token]);

  const openEdit = (s: StaffRow) => {
    setEditing(s);
    setForm({
      name: s.name, bio: s.bio ?? '', photoUrl: s.photo_url ?? '',
      email: s.email ?? '', phone: s.phone ?? '',
    });
    setRota(s.availability ?? []);
    setError(null);
  };

  const save = async () => {
    setError(null);
    try {
      let id = editing?.id;
      if (editing) {
        await api(`/api/owner/staff/${id}`, {
          method: 'PATCH', token,
          body: { name: form.name, bio: form.bio, photo_url: form.photoUrl, email: form.email, phone: form.phone },
        });
      } else {
        const res = await api<{ staff: { id: string } }>('/api/owner/staff', {
          method: 'POST', token, body: form,
        });
        id = res.staff.id;
      }
      await api(`/api/owner/staff/${id}/availability`, {
        method: 'PUT', token, body: { availability: rota },
      });
      setEditing(null); setCreating(false); setForm(blank); setRota([]);
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const remove = async (s: StaffRow) => {
    setError(null);
    try {
      await api(`/api/owner/staff/${s.id}`, { method: 'DELETE', token });
      setEditing(null); load();
    } catch (e) { setError((e as Error).message); }
  };

  const setDay = (day: number, patch: Partial<Avail> | null) => {
    setRota((r) => {
      const without = r.filter((a) => a.dayOfWeek !== day);
      if (patch === null) return without;
      const existing = r.find((a) => a.dayOfWeek === day) ?? { dayOfWeek: day, startTime: '09:00', endTime: '17:00' };
      return [...without, { ...existing, ...patch }].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    });
  };

  return (
    <div className="max-w-3xl">
      <div className="flex items-center justify-between">
        <h1 className="font-display text-4xl">Barbers</h1>
        <button onClick={() => { setCreating(true); setForm(blank); setRota([]); setError(null); }} className="btn-primary py-2 text-sm">
          Add a barber
        </button>
      </div>

      {error && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-8">
        {!staff ? <Spinner /> : staff.length === 0 ? (
          <Empty title="No barbers yet. Add one and customers can start booking." />
        ) : (
          <div className="card divide-y divide-steel/15">
            {staff.map((s) => (
              <button key={s.id} onClick={() => openEdit(s)} className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-chalk">
                {s.photo_url ? (
                  <img src={s.photo_url} alt="" className="h-12 w-12 object-cover" />
                ) : (
                  <div className="flex h-12 w-12 items-center justify-center bg-enamel/10 font-display text-lg text-enamel/50">
                    {s.name.charAt(0)}
                  </div>
                )}
                <span className="flex-1">
                  <span className="font-medium">{s.name}</span>
                  <span className="block text-sm text-steel">
                    {s.availability?.length
                      ? `Works ${s.availability.length} day${s.availability.length > 1 ? 's' : ''} a week`
                      : 'No hours set — not bookable'}
                  </span>
                </span>
                <span className="text-steel">Edit</span>
              </button>
            ))}
          </div>
        )}
      </div>

      {(editing || creating) && (
        <Modal title={editing ? editing.name : 'Add a barber'} onClose={() => { setEditing(null); setCreating(false); }}>
          <div className="space-y-4">
            <Field label="Name">
              <input className="field" value={form.name} onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>
            <Field label="Photo URL" hint="Paste a link to their photo.">
              <input className="field font-mono text-sm" value={form.photoUrl} onChange={(e) => setForm({ ...form, photoUrl: e.target.value })} />
            </Field>
            <Field label="Short bio" hint="Shown on the website.">
              <textarea className="field" rows={2} value={form.bio} onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </Field>

            <div>
              <p className="label mb-2">Working hours</p>
              <div className="space-y-1.5">
                {[1,2,3,4,5,6,0].map((d) => {
                  const a = rota.find((x) => x.dayOfWeek === d);
                  return (
                    <div key={d} className="flex items-center gap-2">
                      <label className="flex w-28 items-center gap-2 text-sm">
                        <input
                          type="checkbox" checked={Boolean(a)}
                          onChange={(e) => setDay(d, e.target.checked ? {} : null)}
                        />
                        {DAY_NAMES[d]}
                      </label>
                      {a ? (
                        <>
                          <input type="time" className="field w-28 py-1" value={a.startTime.slice(0,5)}
                            onChange={(e) => setDay(d, { startTime: e.target.value })} />
                          <span className="text-steel">–</span>
                          <input type="time" className="field w-28 py-1" value={a.endTime.slice(0,5)}
                            onChange={(e) => setDay(d, { endTime: e.target.value })} />
                        </>
                      ) : (
                        <span className="text-sm text-steel">Off</span>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            <div className="flex gap-2 pt-2">
              <button onClick={save} disabled={!form.name.trim()} className="btn-primary flex-1">
                Save
              </button>
              {editing && (
                <button onClick={() => remove(editing)} className="btn-ghost text-signal">
                  Remove
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}
    </div>
  );
}
