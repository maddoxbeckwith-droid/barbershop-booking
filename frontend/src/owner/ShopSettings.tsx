import { useEffect, useState, useCallback } from 'react';
import { useOutletContext } from 'react-router-dom';
import { api, assetUrl } from '../lib/api';
import type { Shop, Faq, Photo, Staff } from '../lib/api';
import type { OwnerContext } from './OwnerLayout';
import { useOwnerAuth } from '../lib/auth';
import { Spinner, Field, ErrorNote, Empty, Toast } from '../components/ui';
import ImageUpload, { MultiImageUpload } from '../components/ImageUpload';
import ReviewsManager from './ReviewsManager';

/**
 * Fixed / added here:
 *  - LOGO, HEADER PHOTO and GALLERY UPLOADS. Everything was a "paste a
 *    URL" text box, which is not a thing a barbershop owner will ever
 *    do. Pasting still works — the box is still there — but there is
 *    now a real file picker beside it.
 *  - `load()` read FAQs and gallery photos from the PUBLIC endpoint
 *    (/api/shop/:slug). That put owner settings behind the public rate
 *    limit and broke entirely for a shop with is_active = false. Now
 *    reads /api/owner/faqs and /api/owner/portfolio.
 *  - No error handling on load: one failed request left a permanent
 *    spinner with no explanation.
 *  - `saveFaqs` and `addPhoto` had no try/catch, so a failure was
 *    completely silent — the owner thought it had saved.
 *  - Saving the shop name didn't refresh it in the sidebar.
 *
 * NEEDS TESTING: upload a logo and a header photo, save, then load the
 * public page and confirm both appear.
 */
export default function ShopSettings() {
  const { token } = useOwnerAuth();
  const ctx = useOutletContext<OwnerContext | null>();

  const [shop, setShop] = useState<Shop | null>(null);
  const [faqs, setFaqs] = useState<Faq[]>([]);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [staff, setStaff] = useState<Staff[]>([]);
  const [staffPw, setStaffPw] = useState('');
  const [galleryStaffId, setGalleryStaffId] = useState('');
  const [newPhotoUrl, setNewPhotoUrl] = useState('');
  const [msg, setMsg] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const flash = (m: string) => { setMsg(m); setTimeout(() => setMsg(null), 2500); };

  const load = useCallback(async () => {
    setError(null);
    try {
      // Fetched in parallel; owner endpoints only.
      const [s, f, p, st] = await Promise.all([
        api<{ shop: Shop }>('/api/owner/shop', { token }),
        api<{ faqs: Faq[] }>('/api/owner/faqs', { token }),
        api<{ portfolio: Photo[] }>('/api/owner/portfolio', { token }),
        api<{ staff: Staff[] }>('/api/owner/staff', { token }),
      ]);
      setShop(s.shop);
      setFaqs(f.faqs);
      setPhotos(p.portfolio);
      setStaff(st.staff);
    } catch (e) {
      setError((e as Error).message);
    }
  }, [token]);

  useEffect(() => { load(); }, [load]);

  const set = (k: keyof Shop, v: string) =>
    setShop((prev) => (prev ? ({ ...prev, [k]: v } as Shop) : prev));

  const saveShop = async () => {
    if (!shop) return;
    setError(null);
    setSaving(true);
    try {
      await api('/api/owner/shop', {
        method: 'PATCH', token,
        body: {
          shop_name: shop.shop_name, logo_url: shop.logo_url, hero_image_url: shop.hero_image_url,
          about_text: shop.about_text, address_line1: shop.address_line1,
          address_line2: shop.address_line2, city: shop.city, postcode: shop.postcode,
          phone: shop.phone, public_email: shop.public_email,
          instagram_url: shop.instagram_url, google_place_id: shop.google_place_id,
        },
      });
      // Refresh the shell so a renamed shop updates in the sidebar.
      ctx?.reloadShop?.();
      flash('Shop details saved');
    } catch (e) { setError((e as Error).message); }
    finally { setSaving(false); }
  };

  const saveFaqs = async () => {
    setError(null);
    try {
      await api('/api/owner/faqs', { method: 'PUT', token, body: { faqs } });
      flash('Questions saved');
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const saveStaffPw = async () => {
    setError(null);
    try {
      await api('/api/owner/staff-password', { method: 'PUT', token, body: { password: staffPw } });
      setStaffPw('');
      flash('Barbers can now log in with that password');
    } catch (e) { setError((e as Error).message); }
  };

  const addPhotoByUrl = async () => {
    setError(null);
    try {
      await api('/api/owner/portfolio', {
        method: 'POST', token,
        body: {
          photoUrl: newPhotoUrl.trim(),
          staffId: galleryStaffId || undefined,
        },
      });
      setNewPhotoUrl('');
      load();
    } catch (e) { setError((e as Error).message); }
  };

  const removePhoto = async (id: string) => {
    setError(null);
    try {
      await api(`/api/owner/portfolio/${id}`, { method: 'DELETE', token });
      setPhotos((ps) => ps.filter((p) => p.id !== id)); // instant, no flicker
    } catch (e) { setError((e as Error).message); load(); }
  };

  if (error && !shop) return <ErrorNote onRetry={load}>{error}</ErrorNote>;
  if (!shop) return <Spinner label="Loading your shop details" />;

  return (
    <div className="max-w-2xl space-y-14 pb-16">
      <Toast message={msg} />
      {error && <ErrorNote>{error}</ErrorNote>}

      {/* ---------------------- SHOP DETAILS ---------------------- */}
      <section>
        <h1 className="font-display text-3xl sm:text-4xl">Shop details</h1>
        <p className="mt-2 text-steel">This is what customers see on your website.</p>

        <div className="mt-6 space-y-6">
          <Field label="Shop name">
            <input className="field" value={shop.shop_name}
              onChange={(e) => set('shop_name', e.target.value)} />
          </Field>

          <div>
            <p className="label mb-1.5">Logo</p>
            <ImageUpload
              endpoint="/api/owner/upload/logo"
              token={token}
              value={shop.logo_url}
              label="Upload a logo"
              onUploaded={(url) => { set('logo_url', url); flash('Logo uploaded'); ctx?.reloadShop?.(); }}
            />
            <input
              className="field mt-2 font-mono text-xs"
              placeholder="…or paste an image URL"
              value={shop.logo_url ?? ''}
              onChange={(e) => set('logo_url', e.target.value)}
            />
          </div>

          <div>
            <p className="label mb-1.5">Header photo</p>
            <p className="mb-2 text-xs text-steel">Sits behind your shop name at the top of the page.</p>
            <ImageUpload
              endpoint="/api/owner/upload/hero"
              token={token}
              value={shop.hero_image_url}
              label="Upload a header photo"
              onUploaded={(url) => { set('hero_image_url', url); flash('Header photo uploaded'); }}
            />
            <input
              className="field mt-2 font-mono text-xs"
              placeholder="…or paste an image URL"
              value={shop.hero_image_url ?? ''}
              onChange={(e) => set('hero_image_url', e.target.value)}
            />
          </div>

          <Field label="About">
            <textarea className="field" rows={3} value={shop.about_text ?? ''}
              onChange={(e) => set('about_text', e.target.value)} />
          </Field>

          <div className="grid gap-4 sm:grid-cols-2">
            <Field label="Address"><input className="field" value={shop.address_line1 ?? ''} onChange={(e) => set('address_line1', e.target.value)} /></Field>
            <Field label="Address line 2"><input className="field" value={shop.address_line2 ?? ''} onChange={(e) => set('address_line2', e.target.value)} /></Field>
            <Field label="Town"><input className="field" value={shop.city ?? ''} onChange={(e) => set('city', e.target.value)} /></Field>
            <Field label="Postcode"><input className="field" value={shop.postcode ?? ''} onChange={(e) => set('postcode', e.target.value)} /></Field>
            <Field label="Phone"><input className="field" type="tel" value={shop.phone ?? ''} onChange={(e) => set('phone', e.target.value)} /></Field>
            <Field label="Email" hint="New bookings are emailed here."><input className="field" type="email" value={shop.public_email ?? ''} onChange={(e) => set('public_email', e.target.value)} /></Field>
          </div>

          <Field
            label="Google Place ID"
            hint="Pulls your Google reviews onto the site. Find it at developers.google.com/maps/documentation/places/web-service/place-id"
          >
            <input className="field font-mono text-sm" value={shop.google_place_id ?? ''}
              onChange={(e) => set('google_place_id', e.target.value)} />
          </Field>

          <Field label="Instagram">
            <input className="field font-mono text-sm" value={shop.instagram_url ?? ''}
              onChange={(e) => set('instagram_url', e.target.value)} />
          </Field>
        </div>

        <button onClick={saveShop} disabled={saving} className="btn-primary mt-6">
          {saving ? 'Saving…' : 'Save shop details'}
        </button>
      </section>

      {/* ---------------------- BARBER LOGIN ---------------------- */}
      <section>
        <h2 className="font-display text-2xl sm:text-3xl">Barber login</h2>
        <p className="mt-2 text-steel">
          One password for the whole shop. Your barbers use it to see their own day.
        </p>
        <div className="mt-4 flex flex-wrap gap-2">
          <input className="field flex-1" type="password" placeholder="New password"
            autoComplete="new-password" value={staffPw}
            onChange={(e) => setStaffPw(e.target.value)} />
          <button onClick={saveStaffPw} disabled={staffPw.length < 6}
            className="btn-primary whitespace-nowrap">
            Set password
          </button>
        </div>
        <p className="mt-2 text-xs text-steel">At least 6 characters.</p>
      </section>

      {/* ---------------------- WORK GALLERY ---------------------- */}
      <section>
        <h2 className="font-display text-2xl sm:text-3xl">Work gallery</h2>
        <p className="mt-2 text-steel">Photos of cuts. Shown on your website.</p>

        <div className="mt-4 space-y-3">
          <div className="flex flex-wrap items-center gap-2">
            <select className="field w-auto" value={galleryStaffId}
              onChange={(e) => setGalleryStaffId(e.target.value)}>
              <option value="">Any barber</option>
              {staff.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}
            </select>
            {/* NEEDS TESTING: select several photos at once and confirm
                they all appear in the grid below without a refresh. */}
            <MultiImageUpload
              endpoint="/api/owner/upload/portfolio"
              token={token}
              staffId={galleryStaffId || undefined}
              onUploaded={() => { flash('Photos added'); load(); }}
            />
          </div>

          <div className="flex flex-wrap gap-2">
            <input className="field flex-1 font-mono text-xs" placeholder="…or paste an image URL"
              value={newPhotoUrl} onChange={(e) => setNewPhotoUrl(e.target.value)} />
            <button onClick={addPhotoByUrl} disabled={!newPhotoUrl.trim()} className="btn-ghost whitespace-nowrap">
              Add link
            </button>
          </div>
        </div>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-5">
          {photos.map((p) => (
            <div key={p.id} className="group relative">
              <img src={assetUrl(p.photo_url)} alt={p.caption ?? ''} loading="lazy"
                className="aspect-square w-full object-cover" />
              <button onClick={() => removePhoto(p.id)}
                className="absolute right-1 top-1 bg-ink/80 px-2 py-0.5 text-xs text-chalk opacity-0 transition-opacity focus:opacity-100 group-hover:opacity-100">
                Remove
              </button>
            </div>
          ))}
        </div>
        {photos.length === 0 && <div className="mt-4"><Empty title="No photos yet." /></div>}
      </section>

      {/* ----------------------- REVIEWS ------------------------- */}
      {/* Owner-written reviews drive the carousel on the public page.
          They take priority over Google — see ReviewsCarousel. */}
      <ReviewsManager onChange={() => flash('Reviews updated')} />

      {/* ------------------------- FAQ --------------------------- */}
      <section>
        <h2 className="font-display text-2xl sm:text-3xl">Good to know</h2>
        <p className="mt-2 text-steel">Questions customers ask. Shown on your website.</p>
        <div className="mt-4 space-y-3">
          {faqs.length === 0 && <Empty title="No questions yet." />}
          {faqs.map((f, i) => (
            <div key={f.id ?? i} className="card space-y-2 p-3">
              <input className="field font-medium" placeholder="Question" value={f.question}
                onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, question: e.target.value } : x))} />
              <textarea className="field" rows={2} placeholder="Answer" value={f.answer}
                onChange={(e) => setFaqs(faqs.map((x, j) => j === i ? { ...x, answer: e.target.value } : x))} />
              <button onClick={() => setFaqs(faqs.filter((_, j) => j !== i))}
                className="text-sm text-signal underline underline-offset-4">Remove</button>
            </div>
          ))}
        </div>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={() => setFaqs([...faqs, { question: '', answer: '' }])} className="btn-ghost">
            Add a question
          </button>
          <button onClick={saveFaqs} className="btn-primary">Save questions</button>
        </div>
        <p className="mt-2 text-xs text-steel">Blank questions are dropped when you save.</p>
      </section>
    </div>
  );
}
