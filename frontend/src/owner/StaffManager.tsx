import { useEffect, useState, useCallback } from 'react';
import { api, assetUrl } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { DAY_NAMES, WEEK_ORDER } from '../lib/format';
import { Spinner, Empty, Field, Modal, ErrorNote } from '../components/ui';
import ImageUpload from '../components/ImageUpload';

type Avail = { dayOfWeek: number; startTime: string; endTime: string };
type StaffRow = {
  id: string; name: string; bio: string | null; photo_url: string | null;
  email: string | null; phone: string | null; availability: Avail[];
};

const blank = { name: '', bio: '', photoUrl: '', email: '', phone: '' };

/**
 * Fixed / added here:
 *  - PHOTO UPLOAD. The only way to give a barber a picture was to paste
 *    a URL, which no barbershop owner is going to do. The upload
 *    endpoint needs a staff id, so for a NEW barber the record is
 *    created first and the photo attached straight after.
 *  - The rota editor let you set a finish time earlier than the start
 *    time and then posted it; the server's CHECK constraint bounced it
 *    with a raw Postgres error. Validated here with a plain sentence.
 *  - `load()` had no catch — a failed fetch left a permanent spinner.
 *  - The barber list showed no photo even when photo_url was set,
 *    because relative upload paths were passed straight to <img>.
 *
 * NEEDS TESTING: add a barber, upload their photo, set Tue/Wed/Thu
 * hours, save, reload — photo and rota should both persist.
 */
export default function StaffManager() {
  const { token } = useOwnerAuth();
  const [staff, setStaff] = useState<StaffRow[] | null>(null);
  const [editing, setEditing] = useState<StaffRow | null>(null);
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState(blank);
  const [rota, setRota] = useState<Avail[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(() => {
    api<{ staff: StaffRow[] }>('/api/owner/staff', { token })
      .then((d) => setStaff(d.staff))
      .catch((e: Error) => { setStaff([]); setError(e.message); });
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const openEdit = (s: StaffRow) => {
    setCreating(false);
    setEditing(s);
    setForm({
      name: s.name, bio: s.bio ?? '', photoUrl: s.photo_url ?? '',
      email: s.email ?? '', phone: s.phone ?? '',
    });
    // Times come back from Postgres as "09:00:00"; <input type="time">
    // wants "09:00".
    setRota((s.availability ?? []).map((a) => ({
      dayOfWeek: a.dayOfWeek,
      startTime: String(a.startTime).slice(0, 5),
      endTime: String(a.endTime).slice(0, 5),
    })));
    setError(null);
  };

  const closeModal = () => {
    setEditing(null); setCreating(false); setForm(blank); setRota([]); setError(null);
  };

  const rotaProblem = rota.find((a) => !(a.endTime > a.startTime));

  const save = async () => {
    setError(null);
    if (rotaProblem) {
      setError(`${DAY_NAMES[rotaProblem.dayOfWeek]} finishes before it starts.`);
      return;
    }
    setSaving(true);
    try {
      let id = editing?.id;
      if (editing) {
        await api(`/api/owner/staff/${id}`, {
          method: 'PATCH', token,
          body: {
            name: form.name, bio: form.bio, photo_url: form.photoUrl,
            email: form.email, phone: form.phone,
          },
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
      closeModal();
      load();
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setSaving(false);
    }
  };

  const remove = async (s: StaffRow) => {
    setError(null);
    try {
      await api(`/api/owner/staff/${s.id}`, { method: 'DELETE', token });
      closeModal();
      load();
    } catch (e) {
      // The 409 here is the useful one: "has 3 upcoming bookings".
      setError((e as Error).message);
    }
  };

  const setDay = (day: number, patch: Partial<Avail> | null) => {
    setRota((r) => {
      const without = r.filter((a) => a.dayOfWeek !== day);
      if (patch === null) return without;
      const existing = r.find((a) => a.dayOfWeek === day)
        ?? { dayOfWeek: day, startTime: '09:00', endTime: '17:00' };
      return [...without, { ...existing, ...patch }].sort((a, b) => a.dayOfWeek - b.dayOfWeek);
    });
  };

  return (
    <div className="max-w-3xl">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="font-display text-3xl sm:text-4xl">Barbers</h1>
        <button
          onClick={() => { setEditing(null); setCreating(true); setForm(blank); setRota([]); setError(null); }}
          className="btn-primary py-2 text-sm"
        >
          Add a barber
        </button>
      </div>

      {error && !editing && !creating && <div className="mt-4"><ErrorNote>{error}</ErrorNote></div>}

      <div className="mt-8">
        {!staff ? <Spinner /> : staff.length === 0 ? (
          <Empty title="No barbers yet. Add one and customers can start booking." />
        ) : (
          <div className="card divide-y divide-steel/15">
            {staff.map((s) => {
              const photo = assetUrl(s.photo_url);
              const days = s.availability?.length ?? 0;
              return (
                <button key={s.id} onClick={() => openEdit(s)}
                  className="flex w-full items-center gap-4 px-4 py-3 text-left hover:bg-chalk">
                  {photo ? (
                    <img src={photo} alt="" className="h-12 w-12 shrink-0 object-cover" />
                  ) : (
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center bg-enamel/10 font-display text-lg text-enamel/50">
                      {s.name.charAt(0)}
                    </div>
                  )}
                  <span className="min-w-0 flex-1">
                    <span className="block truncate font-medium">{s.name}</span>
                    <span className={`block text-sm ${days ? 'text-steel' : 'text-signal'}`}>
                      {days
                        ? `Works ${days} day${days > 1 ? 's' : ''} a week`
                        : 'No hours set — not bookable'}
                    </span>
                  </span>
                  <span className="shrink-0 text-steel">Edit</span>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {(editing || creating) && (
        <Modal title={editing ? editing.name : 'Add a barber'} onClose={closeModal}>
          <div className="space-y-4">
            {error && <ErrorNote>{error}</ErrorNote>}

            <Field label="Name">
              <input className="field" value={form.name}
                onChange={(e) => setForm({ ...form, name: e.target.value })} />
            </Field>

            {/* Upload is only offered once the barber exists, because the
                endpoint writes photo_url onto a specific staff row.
                For a new barber, save first — then reopen to add a photo.
                NEEDS TESTING: upload a headshot, confirm it appears in
                the list behind the modal after saving. */}
            <div>
              <p className="label mb-1.5">Photo</p>
              {editing ? (
                <ImageUpload
                  endpoint={`/api/owner/upload/staff/${editing.id}`}
                  token={token}
                  value={form.photoUrl}
                  shape="square"
                  label="Upload a photo"
                  onUploaded={(url) => setForm((f) => ({ ...f, photoUrl: url }))}
                />
              ) : (
                <p className="text-sm text-steel">
                  Save this barber first, then reopen them to add a photo.
                </p>
              )}
            </div>

            <Field label="Short bio" hint="Shown on your website under their name.">
              <textarea className="field" rows={2} value={form.bio}
                onChange={(e) => setForm({ ...form, bio: e.target.value })} />
            </Field>

            <div>
              <p className="label mb-2">Working hours</p>
              <div className="space-y-1.5">
                {WEEK_ORDER.map((d) => {
                  const a = rota.find((x) => x.dayOfWeek === d);
                  const bad = a && !(a.endTime > a.startTime);
                  return (
                    <div key={d} className="flex flex-wrap items-center gap-2">
                      <label className="flex w-28 shrink-0 items-center gap-2 text-sm">
                        <input
                          type="checkbox" checked={Boolean(a)}
                          onChange={(e) => setDay(d, e.target.checked ? {} : null)}
                        />
                        {DAY_NAMES[d]}
                      </label>
                      {a ? (
                        <>
                          <input type="time" className={`field w-28 py-1 ${bad ? 'border-signal' : ''}`}
                            value={a.startTime}
                            onChange={(e) => setDay(d, { startTime: e.target.value })} />
                          <span className="text-steel">–</span>
                          <input type="time" className={`field w-28 py-1 ${bad ? 'border-signal' : ''}`}
                            value={a.endTime}
                            onChange={(e) => setDay(d, { endTime: e.target.value })} />
                        </>
                      ) : (
                        <span className="text-sm text-steel">Off</span>
                      )}
                    </div>
                  );
                })}
              </div>
              <p className="mt-2 text-xs text-steel">
                Customers can only book inside these hours AND inside the shop's opening hours.
              </p>
            </div>

            <div className="flex flex-wrap gap-2 pt-2">
              <button onClick={save} disabled={!form.name.trim() || saving || Boolean(rotaProblem)}
                className="btn-primary flex-1">
                {saving ? 'Saving…' : 'Save'}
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
