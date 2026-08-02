import { useEffect, useState } from 'react';
import { api, Shop, Faq, Photo, Staff } from '../lib/api';
import { useOwnerAuth } from '../lib/auth';
import { Spinner, Field, ErrorNote, Empty } from '../components/ui';

export default function ShopSettings() {
  const { token } = useOwnerAuth();
  const [shop, setShop] = useState<Shop | null>(null);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffPw, setStaffPw] = useState('');
  const [newPhoto, setNewPhoto] = useState({ url: '', staffId: '', caption: '' });
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = async () => {
    const { shop } = await api<{ shop: Shop }>('/api/owner/shop', { token });
    setShop(shop);
    const pub = await api<{ faqs: Faq[]; portfolio: Photo[] }>(`/api/shop/${shop.slug}`);
    setFaqs(pub.faqs);
    setPhotos(pub.portfolio);
    const s = await api<{ staff: Staff[] }>('/api/owner/staff', { token });
    setStaff(s.staff);
  };
  useEffect(() => { load(); }, [token]);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2500); };

  const saveShop = async () => {
    if (!shop) return;
    setError(null);
    try {
      await api('/api/owner/shop', {
        method: 'PATCH', token,
        body: {
          shop_name: shop.shop_name, logo_url: shop.logo_url, hero_image_url: shop.hero_image_url,
          about_text: shop.about_text, address_line1: shop.address_line1, address_line2: shop.address_line2,
          city: shop.city, postcode: shop.postcode, phone: shop.phone,
          public_email: shop.public_email, instagram_url: shop.instagram_url,
          google_place_id: (shop as Shop & { google_place_id?: string }).google_place_id,
        },
      });
      flash('Shop details saved');
    } catch (e) { setError((e as Error).message); }
  };

  const saveFaqs = async () => {
    await api('/api/owner/faqs', { method: 'PUT', token, body: { faqs } });
    flash('Questions saved');
  };

  const saveStaffPw = async () => {
    setError(null);
    try {
      await api('/api/owner/staff-password', { method: 'PUT', token, body: { password: staffPw } });
      setStaffPw('');
      flash('Barbers can now log in with that password');
    } catch (e) { setError((e as Error).message); }
  };

  const addPhoto = async () => {
    await api('/api/owner/portfolio', {
      method: 'POST', token,
      body: { photoUrl: newPhoto.url, staffId: newPhoto.staffId || undefined, caption: newPhoto.caption || undefined },
    });
    setNewPhoto({ url: '', staffId: '', caption: '' });
    load();
  };

  const removePhoto = async (id: string) => {
    await api(`/api/owner/portfolio/${id}`, { method: 'DELETE', token });
    load();
  };

  if (!shop) return <Spinner />;
  const set = (k: keyof Shop, v: string) =>
    setShop({ ...shop, [k]: v } as Shop);

  return (
    <div className="max-w-2xl space-y-14 pb-16">
      {msg && <p className="fixed bottom-6 right-6 z-50 bg-enamel px-4 py-2 text-sm text-chalk">{msg}</p>}
      {error && <ErrorNote>{error}</ErrorNote>}

      <section>
        <h1 className="font-display text-4xl">Shop details</h1>
        <p className="mt-2 text-steel">This is what customers see on your website.</p>
        <div className="mt-6 space-y-4">
          <Field label="Shop name">
            <input className="field" value={shop.shop_name} onChange={(e) => set('shop_name', e.target.value)} />
          </Field>
          <Field label="Logo URL">
            <input className="field font-mono text-sm" value={shop.logo_url ?? ''} onChange={(e) => set('logo_url', e.target.value)} />
          </Field>
          <Field label="Header photo URL" hint="Sits behind your shop name.">
            <input className="field font-mono text-sm" value={shop.hero_image_url ?? ''} onChange={(e) => set('hero_image_url', e.target.value)} />
          </Field>
          <Field label="About">
            <textarea className="field" rows={3} value={shop.about_text ?? ''} onChange={(e) => set('about_text', e.target.value)} />
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address"><input className="field" value={shop.address_line1 ?? ''} onChange={(e) => set('address_line1', e.target.value)} /></Field>
            <Field label="Address line 2"><input className="field" value={shop.address_line2 ?? ''} onChange={(e) => set('address_line2', e.target.value)} /></Field>
            <Field label="Town"><input className="field" value={shop.city ?? ''} onChange={(e) => set('city', e.target.value)} /></Field>
            <Field label="Postcode"><input className="field" value={shop.postcode ?? ''} onChange={(e) => set('postcode', e.target.value)} /></Field>
            <Field label="Phone"><input className="field" value={shop.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
            <Field label="Email" hint="New bookings are emailed here."><input className="field" value={shop.public_email ?? ''} onChange={(e) => set('public_email', e.target.value)} /></Field>
          </div>
          <Field
            label="Google Place ID"
            hint="Pulls your Google reviews onto the site. Find it at developers.google.com/maps/documentation/places/web-service/place-id"
          >
            <input
              className="field font-mono text-sm"
              value={(shop as Shop & { google_place_id?: string }).google_place_id ?? ''}
              onChange={(e) => set('google_place_id' as keyof Shop, e.target.value)}
            />
          </Field>
          <Field label="Instagram">
            <input className="field font-mono text-sm" value={shop.instagram_url ?? ''} onChange={(e) => set('instagram_url', e.target.value)} />
          </Field>
        </div>
        <button onClick={saveShop} className="btn-primary mt-6">Save shop details</button>
      </section>

      <section>
        <h2 className="font-display text-3xl">Barber login</h2>
        <p className="mt-2 text-steel">
          One password for the whole shop. Your barbers use it to see their own day.
        </p>
        <div className="mt-4 flex gap-2">
          <input className="field" type="password" placeholder="New password" value={staffPw}
            onChange={(e) => setStaffPw(e.target.value)} />
          <button onClick={saveStaffPw} disabled={staffPw.length < 6} className="btn-primary whitespace-nowrap">
            Set password
          </button>
        </div>
      </section>

      <section>
        <h2 className="font-display text-3xl">Work gallery</h2>
        <div className="mt-4 space-y-2">
          <input className="field font-mono text-sm" placeholder="Photo URL" value={newPhoto.url}
            onChange={(e) => setNewPhoto({ ...newPhoto, url: e.target.value })} />
          <div className="flex gap-2">
            <select className="field" value={newPhoto.staffId}
              onChange={(e) => setNewPhoto({ ...newPhoto, staffId: e.target.value })}>
              <option value="">Any barber</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            <input className="field" placeholder="Caption (optional)" value={newPhoto.caption}
              onChange={(e) => setNewPhoto({ ...newPhoto, caption: e.target.value })} />
            <button onClick={addPhoto} disabled={!newPhoto.url.trim()} className="btn-primary whitespace-nowrap">Add</button>
          </div>
        </div>
        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {photos.map((p) => (
            <div key={p.id} className="group relative">
              <img src={p.photo_url} alt="" className="aspect-square w-full object-cover" />
              <button onClick={() => removePhoto(p.id)}
                className="absolute right-1 top-1 bg-ink/80 px-2 py-0.5 text-xs text-chalk opacity-0 group-hover:opacity-100">
                Remove
              </button>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h2 className="font-display text-3xl">Good to know</h2>
        <p className="mt-2 text-steel">Questions customers ask. Shown on your website.</p>
        <div className="mt-4 space-y-3">
          {faqs.length === 0 && <Empty title="No questions yet." />}
          {faqs.map((f, i) => (
            <div key={i} className="card space-y-2 p-3">
              <input className="field font-medium" placeholder="Question" value={f.question}
                onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} />
              <textarea className="field" rows={2} placeholder="Answer" value={f.answer}
                onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, answer: e.target.value } : x))} />
              <button onClick={() => setFaqs(faqs.filter((_, j) => j !== i))}
                className="text-sm text-signal underline underline-offset-4">Remove</button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex gap-2">
          <button onClick={() => setFaqs([...faqs, { question: '', answer: '' }])} className="btn-ghost">
            Add a question
          </button>
          <button onClick={saveFaqs} className="btn-primary">Save questions</button>
        </div>
      </section>
    </div>
  );
}
