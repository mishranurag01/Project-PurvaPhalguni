import React, { useEffect, useState } from 'react';
import { Sun, Moon, Monitor, X, Plus } from 'lucide-react';
import type { ServicePlan } from '../../types/practice';
import type { ServicePriceConfig } from '../../utils/servicePricing';
import { servicePriceDisplay } from '../../utils/servicePricing';

type ThemeMode = 'light' | 'dark' | 'system';
const BASE_TIERS = ['original', 'discounted', 'festive'] as const;

interface Props {
  services: ServicePlan[];
  priceDrafts: Record<string, ServicePriceConfig>;
  availabilityDrafts: Record<string, boolean>;
  getPriceDraft: (service: ServicePlan) => ServicePriceConfig;
  onPriceChange: (service: ServicePlan, patch: Partial<ServicePriceConfig>) => void;
  onAvailabilityChange: (service: ServicePlan, enabled: boolean) => void;
  onSaveAll: () => void;
  saving: boolean;
  errors: Record<string, string>;
  onAddService: () => void;
}

const ServiceIcon: React.FC<{ code: string }> = ({ code }) => {
  const common = { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.6, 'aria-hidden': true as const };
  switch (code) {
    case 'C': return <svg {...common}><rect x="6" y="3" width="12" height="18" rx="2"/><path d="M12 8l1.6 3.4L17 12l-3.4 1.6L12 17l-1.6-3.4L7 12l3.4-1.6z"/></svg>;
    case 'A': return <svg {...common}><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4"/></svg>;
    case 'M': return <svg {...common}><path d="M12 21c4.5-3 7-7 7-11a7 7 0 00-14 0c0 4 2.5 8 7 11z"/><path d="M12 21V9"/></svg>;
    case 'MA': return <svg {...common}><circle cx="12" cy="12" r="9"/><path d="M12 7v10M8 12h8"/></svg>;
    case 'MCa': return <svg {...common}><path d="M4 6h10v14H4z"/><path d="M14 9h6v11h-6"/><circle cx="9" cy="13" r="1.5"/></svg>;
    default: return <svg {...common}><path d="M12 2l2.5 7.5L22 12l-7.5 2.5L12 22l-2.5-7.5L2 12l7.5-2.5z"/></svg>;
  }
};

const inr = (value: number) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 }).format(value);

export const ServicesCatalogPricing: React.FC<Props> = ({
  services, priceDrafts, availabilityDrafts, getPriceDraft, onPriceChange,
  onAvailabilityChange, onSaveAll, saving, errors, onAddService
}) => {
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [themeMode, setThemeMode] = useState<ThemeMode>(() => {
    try { return (localStorage.getItem('pp-theme-mode') as ThemeMode) || 'system'; } catch { return 'system'; }
  });
  const [customName, setCustomName] = useState('');
  const [customPrice, setCustomPrice] = useState('');
  const [customMessage, setCustomMessage] = useState('');
  const [resolvedTheme, setResolvedTheme] = useState<'light' | 'dark'>('light');
  const selected = services.find(service => service.id === selectedId) || null;
  const hasChanges = Object.keys(priceDrafts).length > 0 || Object.keys(availabilityDrafts).length > 0;
  const openCount = services.filter(service => availabilityDrafts[service.id] ?? service.isActive).length;

  useEffect(() => {
    const apply = () => {
      const dark = themeMode === 'dark' || (themeMode === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
      setResolvedTheme(dark ? 'dark' : 'light');
      document.documentElement.dataset.ppCatalogTheme = dark ? 'dark' : 'light';
    };
    apply();
    try { localStorage.setItem('pp-theme-mode', themeMode); } catch { /* storage may be unavailable */ }
    if (themeMode !== 'system') return;
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    media.addEventListener?.('change', apply);
    return () => media.removeEventListener?.('change', apply);
  }, [themeMode]);

  const preview = selected ? getPriceDraft(selected) : null;
  const previewDisplay = preview ? servicePriceDisplay(preview) : null;
  const previewPrice = previewDisplay?.amount ?? 0;
  const previewTierLabel = preview ? (preview.activeTier?.startsWith('custom:') ? preview.customOffers?.find(offer => offer.id === preview.activeTier?.slice(7))?.name || 'Custom offer' : (preview.activeTier ?? 'discounted').toUpperCase()) : '';
  const previewReference = previewDisplay?.references[0]?.amount ?? null;
  const isDirty = (service: ServicePlan) => service.id in priceDrafts || service.id in availabilityDrafts;

  return (
    <section className="pp-ref" data-theme={resolvedTheme}>
      <style>{STYLES}</style>
      <header className="pp-ref-header">
        <div className="pp-ref-brand"><span className="pp-ref-crest">✦</span><span>PurvaPhalguni</span></div>
        <div className="pp-ref-themes" role="group" aria-label="Theme mode">
          <button aria-label="Light theme" className={themeMode === 'light' ? 'active' : ''} onClick={() => setThemeMode('light')}><Sun /></button>
          <button aria-label="Dark theme" className={themeMode === 'dark' ? 'active' : ''} onClick={() => setThemeMode('dark')}><Moon /></button>
          <button aria-label="System theme" className={themeMode === 'system' ? 'active' : ''} onClick={() => setThemeMode('system')}><Monitor /></button>
        </div>
      </header>

      <div className="pp-ref-main">
        <div className="pp-ref-title-row">
          <div><div className="pp-ref-eyebrow">Practice Administration</div><h1>Services &amp; Pricing</h1></div>
          <span className={`pp-ref-status ${hasChanges ? 'dirty' : ''}`}>{hasChanges ? 'Unsaved changes' : 'Live catalog synced'}</span>
          <svg className="pp-ref-motif" viewBox="0 0 120 120" aria-hidden="true"><circle cx="60" cy="60" r="43"/><circle cx="60" cy="60" r="28"/><path d="M60 5v110M5 60h110M21 21l78 78M99 21 21 99"/></svg>
        </div>

        <div className="pp-ref-kpis">
          <div><span>Open Services</span><strong>{openCount}</strong></div>
          <div><span>Total Services</span><strong>{services.length}</strong></div>
        </div>

        <div className="pp-ref-toolbar"><span>Service Catalog</span><button onClick={onAddService}><Plus /> Add Service</button></div>

        <div className="pp-ref-list">
          {services.map(service => {
            const active = availabilityDrafts[service.id] ?? service.isActive;
            const pricing = getPriceDraft(service);
            const display = servicePriceDisplay(pricing);
            const amount = display.amount;
            const reference = display.references[0]?.amount ?? null;
            const Icon = iconFor(service.code);
            return (
              <article key={service.id} className={`pp-ref-service ${selectedId === service.id ? 'selected' : ''} ${isDirty(service) ? 'pending' : ''}`}>
                <button className="pp-ref-service-main" onClick={() => setSelectedId(service.id)} aria-label={`Edit ${service.name} pricing`}>
                  <span className="pp-ref-service-icon"><ServiceIcon code={service.code} /></span>
                  <span className="pp-ref-service-copy">
                    <span className="pp-ref-service-name">{service.name}</span>
                    <span className="pp-ref-price"><b>₹{inr(amount)}</b>{reference !== null && reference > amount && <s>₹{inr(reference)}</s>}<em className={active ? 'open' : ''}>{active ? 'OPEN' : 'CLOSED'}</em></span>
                  </span>
                </button>
                <label className="pp-ref-switch" aria-label={`${service.name} booking availability`}>
                  <input type="checkbox" checked={active} disabled={saving} onChange={event => onAvailabilityChange(service, event.target.checked)} />
                  <span />
                </label>
              </article>
            );
          })}
        </div>

        {Object.entries(errors).map(([id, message]) => <p className="pp-ref-error" key={id}>{services.find(service => service.id === id)?.name}: {message}</p>)}
        <p className="pp-ref-footnote">Changes apply to new booking requests only. Existing appointments remain unchanged.</p>
      </div>

      <div className="pp-ref-savebar"><button disabled={!hasChanges || saving} onClick={onSaveAll}>{saving ? 'Saving changes…' : 'Save all changes'}</button></div>

      {selected && preview && (
        <>
          <button className="pp-ref-backdrop" aria-label="Close pricing editor" onClick={() => setSelectedId(null)} />
          <section className="pp-ref-editor" role="dialog" aria-modal="true" aria-label={`${selected.name} pricing editor`}>
            <div className="pp-ref-handle" />
            <div className="pp-ref-editor-head"><h2>{selected.name} ({selected.code})</h2><button aria-label="Close" onClick={() => setSelectedId(null)}><X /></button></div>
            <div className="pp-ref-preview"><div><span>Client Preview · {previewTierLabel}</span><div><strong>₹{inr(previewPrice)}</strong>{previewReference !== null && previewReference > previewPrice && <s>₹{inr(previewReference)}</s>}</div></div><b>{preview.buttonLabel || 'Book now'}</b></div>
            <div className="pp-ref-tier-heading"><strong>Price tiers &amp; final payable</strong><span>Select radio</span></div>
            <div className="pp-ref-tiers">
              {BASE_TIERS.map(tier => (
                <label className={`pp-ref-tier ${(preview.activeTier ?? 'discounted') === tier ? 'active' : ''}`} key={tier}>
                  <input type="radio" name={`active-tier-${selected.id}`} checked={(preview.activeTier ?? 'discounted') === tier} onChange={() => onPriceChange(selected, { activeTier: tier })} />
                  <span>{tier === 'original' ? 'Original' : tier === 'discounted' ? 'Discounted' : 'Festive'}</span>
                  <input aria-label={`${tier} price`} type="number" min="0" step="1" value={preview[tier]} disabled={saving} onChange={event => onPriceChange(selected, { [tier]: Number(event.target.value) })} />
                </label>
              ))}
              {(preview.customOffers ?? []).map(offer => (
                <div className={`pp-ref-tier ${preview.activeTier === `custom:${offer.id}` ? 'active' : ''}`} key={offer.id}>
                  <input type="radio" name={`active-tier-${selected.id}`} checked={preview.activeTier === `custom:${offer.id}`} onChange={() => onPriceChange(selected, { activeTier: `custom:${offer.id}` })} aria-label={`Use ${offer.name} price`} />
                  <span>{offer.name}</span>
                  <input aria-label={`${offer.name} price`} type="number" min="0" step="1" value={offer.price} disabled={saving} onChange={event => onPriceChange(selected, { customOffers: (preview.customOffers ?? []).map(item => item.id === offer.id ? { ...item, price: Number(event.target.value) } : item) })} />
                  <button type="button" className="pp-ref-tier-delete" disabled={saving} aria-label={`Remove ${offer.name} offer`} onClick={() => onPriceChange(selected, { customOffers: (preview.customOffers ?? []).filter(item => item.id !== offer.id), ...(preview.activeTier === `custom:${offer.id}` ? { activeTier: 'original' as const } : {}) })}>×</button>
                </div>
              ))}
            </div>
            <div className="pp-ref-custom-tier"><input placeholder="Custom offer (e.g. Diwali)" maxLength={40} value={customName} onChange={event => setCustomName(event.target.value)} /><input aria-label="Custom offer price" placeholder="₹ Price" type="number" min="0" max="10000000" step="1" value={customPrice} onChange={event => setCustomPrice(event.target.value)} /><button disabled={!customName.trim() || customPrice === '' || saving} onClick={() => {
              const amount = Number(customPrice);
              if (!Number.isSafeInteger(amount) || amount < 0 || amount > 10000000) { setCustomMessage('Enter a whole-rupee offer price from ₹0 to ₹10,000,000.'); return; }
              if ((preview.customOffers ?? []).length >= 20) { setCustomMessage('A service can have up to 20 custom offers.'); return; }
              const id = crypto.randomUUID().replace(/-/g, '');
              const offer = { id, name: customName.trim(), price: amount };
              onPriceChange(selected, { customOffers: [...(preview.customOffers ?? []), offer], activeTier: `custom:${id}` });
              setCustomName(''); setCustomPrice(''); setCustomMessage('');
            }}>+ Add</button></div>{customMessage && <p className="pp-ref-error" role="status">{customMessage}</p>}
            <label className="pp-ref-field">Booking button label<input value={preview.buttonLabel} maxLength={60} onChange={event => onPriceChange(selected, { buttonLabel: event.target.value })} /></label>
            <label className="pp-ref-toggle-row">Strike original price<input type="checkbox" checked={preview.showOriginal} onChange={event => onPriceChange(selected, { showOriginal: event.target.checked })} /></label>
            <label className="pp-ref-toggle-row">Strike discounted price<input type="checkbox" checked={preview.showDiscounted} onChange={event => onPriceChange(selected, { showDiscounted: event.target.checked })} /></label>
          </section>
        </>
      )}
    </section>
  );
};

const STYLES = `
@import url('https://fonts.googleapis.com/css2?family=Cormorant+Garamond:wght@500;600;700&family=Inter:wght@400;500;600&display=swap');
.pp-ref{--bg:#f6f4ef;--surface:#fff;--soft:#fbfaf7;--text:#1c1917;--muted:#78716c;--border:#e6e0d5;--gold:#c5a059;--accent:#134e4a;--accent-soft:#eff6f5;--switch:#d9d3c7;position:relative;color:var(--text);background:var(--bg);background-image:radial-gradient(circle at 12% 0%,rgba(197,160,89,.09),transparent 42%),radial-gradient(circle at 92% 18%,rgba(19,78,74,.06),transparent 36%);border:1px solid var(--border);border-radius:22px;overflow:hidden;font-family:Inter,Arial,sans-serif;line-height:1.45;min-height:100%;padding-bottom:76px}
.pp-ref[data-theme=dark]{--bg:#0f1115;--surface:#171a21;--soft:#1d212a;--text:#f3f1ec;--muted:#a19c93;--border:#262a34;--gold:#c8a97e;--accent:#2dd4bf;--accent-soft:rgba(45,212,191,.11);--switch:#343a47;background-image:radial-gradient(circle at 12% 0%,rgba(200,169,126,.08),transparent 42%),radial-gradient(circle at 92% 18%,rgba(45,212,191,.06),transparent 36%)}
.pp-ref *{box-sizing:border-box}.pp-ref button,.pp-ref input{font:inherit}.pp-ref{width:100%;max-width:none;margin:0 auto;border:0;border-radius:0;min-height:100vh;padding-bottom:0}.pp-ref-header{height:auto;padding:14px 16px;display:flex;align-items:center;justify-content:space-between;background:var(--surface);border-bottom:1px solid var(--border)}
.pp-ref-brand{display:flex;align-items:center;gap:10px;font:600 22px 'Cormorant Garamond',Georgia,serif}.pp-ref-crest{color:var(--gold);font-size:23px}
.pp-ref-themes{display:flex;gap:2px;padding:3px;border:1px solid var(--border);border-radius:99px;background:var(--soft)}.pp-ref-themes button{width:31px;height:29px;border:0;border-radius:99px;background:transparent;color:var(--muted);display:grid;place-items:center}.pp-ref-themes svg{width:15px;height:15px}.pp-ref-themes button.active{background:var(--surface);color:var(--accent);box-shadow:0 2px 8px #0001}
.pp-ref-main{max-width:1140px;margin:auto;padding:20px 16px 110px}.pp-ref-title-row{position:relative;display:flex;align-items:end;justify-content:space-between;gap:12px;padding:4px 0 17px;border-bottom:1px solid var(--border);margin-bottom:20px;overflow:hidden}
.pp-ref-eyebrow{font-size:10.5px;font-weight:600;letter-spacing:.14em;text-transform:uppercase;color:var(--gold);margin-bottom:4px}.pp-ref-title-row h1{font:600 32px/1.08 'Cormorant Garamond',Georgia,serif;letter-spacing:-.01em;color:var(--text)}
.pp-ref-status{z-index:1;white-space:nowrap;border:1px solid rgba(19,78,74,.2);border-radius:99px;background:var(--accent-soft);color:var(--accent);padding:7px 13px;font-size:12px}.pp-ref-status:before{content:'';display:inline-block;width:7px;height:7px;border-radius:50%;background:currentColor;margin-right:8px}.pp-ref-status.dirty{background:#fef9c3;color:#854d0e;border-color:#c5a059}
.pp-ref-motif{position:absolute;width:130px;height:130px;right:-5px;top:-30px;fill:none;stroke:var(--gold);opacity:.12;pointer-events:none}
.pp-ref-kpis{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px;margin-bottom:25px}.pp-ref-kpis>div{background:var(--surface);border:1px solid var(--border);border-radius:14px;padding:14px 16px;box-shadow:0 2px 10px #00000008}
.pp-ref-kpis span{font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}.pp-ref-kpis strong{display:block;font:600 29px/1.2 'Cormorant Garamond',Georgia,serif;margin-top:3px}
.pp-ref-toolbar{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px;padding:0 2px}.pp-ref-toolbar>span{font-size:11px;font-weight:600;letter-spacing:.1em;text-transform:uppercase;color:var(--muted)}.pp-ref-toolbar button{display:flex;align-items:center;gap:7px;border:1px solid rgba(19,78,74,.2);border-radius:99px;padding:9px 16px;background:var(--surface);color:var(--accent);font-weight:600;font-size:13px;box-shadow:0 2px 10px #00000008}.pp-ref-toolbar svg{width:15px;height:15px}
.pp-ref-list{background:var(--surface);border:1px solid var(--border);border-radius:18px;overflow:hidden;box-shadow:0 2px 10px #00000008}.pp-ref-service{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:15px 16px;border-bottom:1px solid var(--border);min-height:0;position:relative}.pp-ref-service:last-child{border-bottom:0}.pp-ref-service.selected{background:linear-gradient(90deg,var(--accent-soft),var(--surface))}.pp-ref-service.selected:before{content:'';position:absolute;left:0;top:0;bottom:0;width:4px;background:var(--gold)}
.pp-ref-service-main{min-width:0;display:flex;align-items:center;gap:15px;text-align:left;border:0;background:transparent;color:inherit;flex:1;cursor:pointer}.pp-ref-service-icon{width:38px;height:38px;flex:0 0 38px;border:1px solid var(--border);border-radius:10px;background:var(--soft);display:grid;place-items:center;color:var(--accent)}.pp-ref-service-icon svg{width:23px;height:23px;stroke-width:1.7}
.pp-ref-service-copy{display:flex;flex-direction:column;gap:3px;min-width:0}.pp-ref-service-name{font:600 19px/1.15 'Cormorant Garamond',Georgia,serif;white-space:normal}.pp-ref-price{display:flex;align-items:center;gap:9px;flex-wrap:wrap;font-size:12px}.pp-ref-price b{font-weight:700}.pp-ref-price s{color:#999}.pp-ref-price em{font-style:normal;font-size:10px;letter-spacing:.08em;font-weight:600;padding:4px 10px;border-radius:99px;background:#f1eee8;color:#78716c}.pp-ref-price em.open{background:#e6f4f1;color:#134e4a}.pp-ref[data-theme=dark] .pp-ref-price em.open{background:rgba(45,212,191,.13);color:#2dd4bf}.pp-ref[data-theme=dark] .pp-ref-price em{background:#232730;color:#a19c93}
.pp-ref-switch{width:42px;height:24px;flex:0 0 42px;position:relative}.pp-ref-switch input{position:absolute;opacity:0;width:1px;height:1px}.pp-ref-switch span{position:absolute;inset:0;border-radius:99px;background:var(--switch);transition:.2s}.pp-ref-switch span:before{content:'';position:absolute;width:18px;height:18px;left:3px;top:3px;background:white;border-radius:50%;box-shadow:0 1px 3px #0003;transition:.2s}.pp-ref-switch input:checked+span{background:var(--accent)}.pp-ref-switch input:checked+span:before{transform:translateX(18px)}.pp-ref-switch input:focus-visible+span{outline:3px solid var(--gold);outline-offset:3px}
.pp-ref-footnote{font-size:10px;color:var(--muted);margin-top:13px}.pp-ref-error{font-size:12px;color:#b91c1c;margin-top:8px}
.pp-ref-savebar{position:sticky;bottom:0;display:flex;justify-content:center;padding:12px 12px 18px;background:linear-gradient(transparent,var(--bg) 25%);z-index:5}.pp-ref-savebar button{border:1px solid var(--gold);border-radius:99px;background:var(--accent);color:white;padding:12px 28px;font-size:13.5px;font-weight:600;box-shadow:0 8px 24px #0002}.pp-ref[data-theme=dark] .pp-ref-savebar button{color:#0f1115}.pp-ref-savebar button:disabled{opacity:.45;cursor:not-allowed}
.pp-ref-backdrop{position:fixed;inset:0;z-index:70;border:0;background:rgba(0,0,0,.35);backdrop-filter:blur(3px)}.pp-ref-editor{position:fixed;z-index:71;left:50%;bottom:0;transform:translateX(-50%);width:min(680px,100vw);max-height:88dvh;overflow:auto;background:var(--surface);color:var(--text);border-radius:22px 22px 0 0;padding:18px 22px 28px;box-shadow:0 -12px 40px #0002}
.pp-ref-handle{width:36px;height:4px;border-radius:9px;background:var(--border);margin:0 auto 16px}.pp-ref-editor-head{display:flex;justify-content:space-between;align-items:center;padding-bottom:14px;border-bottom:1px solid var(--border);margin-bottom:14px}.pp-ref-editor-head h2{font:600 25px 'Cormorant Garamond',Georgia,serif}.pp-ref-editor-head button{width:36px;height:36px;border-radius:50%;border:1px solid var(--border);background:var(--soft);color:var(--muted);display:grid;place-items:center}.pp-ref-editor-head svg{width:17px}
.pp-ref-preview{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:14px 16px;border:1px solid var(--border);border-left:3px solid var(--gold);border-radius:13px;background:linear-gradient(135deg,var(--soft),var(--bg));margin-bottom:16px}.pp-ref-preview span{font-size:10px;letter-spacing:.1em;text-transform:uppercase;color:var(--gold);font-weight:600}.pp-ref-preview div div{display:flex;align-items:baseline;gap:8px}.pp-ref-preview strong{font:600 23px 'Cormorant Garamond',Georgia,serif}.pp-ref-preview s{font-size:12px;color:var(--muted)}.pp-ref-preview>b{border-radius:99px;background:var(--accent);color:white;padding:9px 14px;font-size:12px}
.pp-ref-tier-heading{display:flex;justify-content:space-between;align-items:center;margin-bottom:9px;font-size:11px;color:var(--muted);letter-spacing:.06em;text-transform:uppercase}.pp-ref-tier-heading span{letter-spacing:0;text-transform:none;font-size:12px}
.pp-ref-tiers{display:flex;flex-direction:column;gap:8px}.pp-ref-tier{display:grid;grid-template-columns:22px 1fr minmax(90px,168px) 24px;align-items:center;gap:9px;padding:10px 12px;border:1px solid var(--border);border-radius:12px;background:var(--soft);font-size:14px}.pp-ref-tier.active{background:var(--accent-soft);border-color:var(--accent)}.pp-ref-tier input[type=radio]{accent-color:var(--accent);width:17px;height:17px}.pp-ref-tier-delete{width:24px;height:30px;min-height:30px;padding:0;border:0;background:transparent;color:var(--muted);font-size:18px}.pp-ref-tier-delete:hover{background:#fee2e2;color:#991b1b}.pp-ref-tier input[type=number],.pp-ref-field input,.pp-ref-custom-tier input{width:100%;min-width:0;border:1px solid var(--border);border-radius:9px;background:var(--surface);color:var(--text);padding:9px 11px;font-size:14px}
.pp-ref-custom-tier{display:grid;grid-template-columns:minmax(0,1fr) 130px auto;gap:8px;padding:12px;border:1px dashed var(--gold);border-radius:13px;margin-top:12px;background:var(--gold-wash)}.pp-ref-custom-tier button{border:0;border-radius:9px;background:var(--accent);color:white;padding:0 14px;font-size:12px;font-weight:600}
.pp-ref-field{display:flex;flex-direction:column;gap:7px;font-size:13px;margin:15px 0}.pp-ref-toggle-row{display:flex;justify-content:space-between;align-items:center;padding:14px 0;border-top:1px solid var(--border);font-size:13px}.pp-ref-toggle-row input{appearance:none;width:44px;height:25px;border-radius:99px;background:var(--switch);position:relative}.pp-ref-toggle-row input:before{content:'';position:absolute;width:19px;height:19px;left:3px;top:3px;border-radius:50%;background:#fff;transition:.2s}.pp-ref-toggle-row input:checked{background:var(--accent)}.pp-ref-toggle-row input:checked:before{transform:translateX(19px)}
@media(min-width:880px){.pp-ref{padding-bottom:0}.pp-ref-main{padding:36px 36px 28px}.pp-ref-editor{top:24px;bottom:auto;left:auto;right:24px;transform:none;width:min(440px,42vw);max-height:calc(100vh - 48px);border-radius:18px;border:1px solid var(--border)}.pp-ref-backdrop{background:rgba(0,0,0,.15)}}
@media(max-width:560px){.pp-ref{border-radius:0}.pp-ref-header{height:auto;padding:14px 16px}.pp-ref-main{padding:20px 16px 110px}.pp-ref-title-row{align-items:center;flex-wrap:wrap}.pp-ref-title-row h1{font-size:31px}.pp-ref-status{font-size:10px;padding:6px 9px}.pp-ref-kpis>div{padding:15px 16px}.pp-ref-service{padding:15px 16px;min-height:0}.pp-ref-service-icon{width:38px;height:38px;flex-basis:38px}.pp-ref-service-name{font-size:19px}.pp-ref-savebar{position:fixed;bottom:calc(76px + env(safe-area-inset-bottom));left:0;right:0}.pp-ref-editor{padding:16px 18px 28px}.pp-ref-custom-tier{grid-template-columns:minmax(0,1fr) 105px auto;gap:6px;padding:9px}.pp-ref-custom-tier input{padding:8px;font-size:12px}.pp-ref-custom-tier button{padding:0 10px}}
`;
