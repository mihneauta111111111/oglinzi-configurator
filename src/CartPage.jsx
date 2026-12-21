import { useEffect, useMemo, useRef, useState } from 'react'
import { contextMarketing, trimiteInitiateCheckout } from './tracking'
import { API_URL, tineMinteComanda } from './api'
import { Link, useNavigate } from 'react-router-dom'
import { useCart, MAX_CART_MIRRORS } from './CartContext'
import MirrorPreview from './MirrorPreview'
import SearchableSelect from './SearchableSelect'
import { getCartShippingTotal, getCartPackagingTotal, getGlassPackagingFee } from './shipping'
import judeteData from './data/judete.json'

const JUDETE_OPTIONS = judeteData.map((j) => ({ value: j.cod, label: j.nume }))
const localitatiModules = import.meta.glob('./data/localitati/*.json')

const THUMB_W = 60
const DESIGN_W = 360
const THUMB_SCALE = THUMB_W / DESIGN_W

function Thumb({ item }) {
  // Inaltimea thumbnail-ului urmeaza proportia reala a oglinzii, altfel
  // cardul scalat ar fi taiat. Produsele mai vechi din cos (salvate inainte
  // de asta) nu au `aspectRatio` - cad pe 1:2, proportia halo.
  const [ratioW, ratioH] = (item.aspectRatio || '1 / 2').split('/').map((n) => parseFloat(n))
  const height = Math.round(THUMB_W * (ratioH / ratioW))
  return (
    <div style={{ position: 'relative', width: THUMB_W + 'px', height: height + 'px', borderRadius: '12px', overflow: 'hidden', flexShrink: 0, background: item.dark ? '#000' : '#fff', boxShadow: `0 0 0 1px rgba(0,0,0,0.06)${item.ledHex ? `, 0 8px 18px -8px ${item.ledHex}cc` : ''}` }}>
      <div style={{ position: 'absolute', top: 0, left: 0, width: DESIGN_W + 'px', transform: `scale(${THUMB_SCALE})`, transformOrigin: 'top left' }}>
        <MirrorPreview {...item} ledHex={item.ledHex} />
      </div>
    </div>
  )
}

function FieldLabel({ children, required }) {
  return (
    <span className="block text-[11px] text-black/45 mb-1">
      {children}{required && <span className="text-red-500"> *</span>}
    </span>
  )
}

function QtyStepper({ qty, onDec, onInc, canInc = true }) {
  const btn = 'w-8 h-8 flex items-center justify-center text-[16px] leading-none text-black/60 hover:text-black transition-colors'
  return (
    <div className="inline-flex items-center rounded-full border border-black/12">
      <button type="button" onClick={onDec} className={btn} aria-label="Scade">-</button>
      <span className="w-6 text-center text-[13px] font-medium">{qty}</span>
      <button
        type="button"
        onClick={onInc}
        disabled={!canInc}
        title={canInc ? undefined : `Maximum ${MAX_CART_MIRRORS} oglinzi pe comanda`}
        className={btn + (canInc ? '' : ' opacity-30 cursor-not-allowed')}
        aria-label="Adauga"
      >+</button>
    </div>
  )
}

export default function CartPage() {
  const { items, removeItem, updateQty, clear, total, count } = useCart()
  const navigate = useNavigate()
  const [form, setForm] = useState({
    customerType: 'pf', lastName: '', firstName: '', phone: '', email: '', address: '', reper: '',
    judet: '', localitate: '', postcode: '',
    companyName: '', cui: '', regCom: '',
    // Cardul ramane implicit: banii sunt deja incasati cand pleaca marfa, iar
    // oglinda e facuta la comanda, deci un refuz la usa inseamna un produs
    // personalizat pe care nu-l mai poate cumpara nimeni altcineva.
    paymentMethod: 'card',
  })
  const [localitatiOptions, setLocalitatiOptions] = useState([])
  const [acceptTerms, setAcceptTerms] = useState(false)
  const [sending, setSending] = useState(false)
  const [sent, setSent] = useState(false)

  const set = (k) => (e) => setForm((f) => ({ ...f, [k]: e.target.value }))
  const goConfigure = () => { navigate('/'); setTimeout(() => document.getElementById('configurator')?.scrollIntoView({ behavior: 'smooth' }), 80) }

  const selectedJudetLabel = JUDETE_OPTIONS.find((j) => j.value === form.judet)?.label || ''

  function handleJudetChange(cod) {
    setForm((f) => ({ ...f, judet: cod, localitate: '' }))
    setLocalitatiOptions([])
  }

  // Localitatile depind de judetul ales - incarcate doar cand e nevoie
  // (import.meta.glob lazy), nu toata tara dintr-o data.
  useEffect(() => {
    if (!form.judet) return
    let cancelled = false
    const loader = localitatiModules[`./data/localitati/${form.judet}.json`]
    if (!loader) return
    loader().then((mod) => {
      if (cancelled) return
      setLocalitatiOptions(mod.default.map((nume) => ({ value: nume, label: nume })))
    })
    return () => { cancelled = true }
  }, [form.judet])

  const shippingCost = useMemo(() => getCartShippingTotal(items, form.judet, form.localitate), [items, form.judet, form.localitate])
  const packagingCost = useMemo(() => getCartPackagingTotal(items, form.judet), [items, form.judet])
  const grandTotal = total + (shippingCost || 0) + packagingCost

  // InitiateCheckout: omul a ajuns in cos cu produse in el - de aici incolo
  // completeaza datele si plateste. O singura raportare pe vizita in cos,
  // chiar daca se mai intoarce sa schimbe cantitati.
  const checkoutTrimis = useRef(false)
  useEffect(() => {
    if (checkoutTrimis.current || !items.length) return
    checkoutTrimis.current = true
    trimiteInitiateCheckout(items, grandTotal)
  }, [items, grandTotal])

  async function handleSubmit(e) {
    e.preventDefault()
    if (!items.length || !acceptTerms) return
    setSending(true)
    try {
      const response = await fetch(API_URL + '/wp-json/halo/v1/request-quote', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          judetNume: selectedJudetLabel,
          subtotal: total,
          shippingCost: shippingCost || 0,
          packagingCost,
          total: grandTotal,
          items,
          // Cookie-urile de atribuire si acordul pentru marketing. Serverul le
          // pastreaza pe comanda si le foloseste cand raporteaza vanzarea
          // dupa plata - vezi contextMarketing() din src/tracking.js.
          ...contextMarketing(),
        }),
      })
      if (response.ok) {
        const result = await response.json()
        // Cine a ales cardul pleaca direct la EuPlatesc, fara ecran
        // intermediar din care s-ar putea intoarce pe site fara sa plateasca.
        // Ramburs: nu e nimic de platit acum, comanda e deja inregistrata.
        // Mergem pe aceeasi pagina de confirmare ca la card - un singur drum
        // de final inseamna un singur loc din care se raporteaza vanzarea.
        if (result.payment_method === 'ramburs') {
          tineMinteComanda(result.order_id, result.order_key)
          navigate('/multumim?comanda=' + encodeURIComponent(result.order_id) + '&cheie=' + encodeURIComponent(result.order_key))
          return
        }
        // Clientul a cerut ramburs, dar serverul nu l-a confirmat - semn ca
        // acolo ruleaza inca o versiune care nu stie de ramburs. Comanda
        // exista oricum, deci o preluam noi. Ce NU facem e sa-l trimitem la o
        // pagina de card pe care tocmai a refuzat-o.
        if (form.paymentMethod === 'ramburs') {
          clear()
          setSent(true)
          return
        }
        if (result.payment_available && result.payment_url) {
          // Cosul NU se goleste aici. Daca omului ii e refuzat cardul sau se
          // razgandeste, se intoarce si il gaseste intact, in loc sa
          // reconfigureze oglinda de la zero - poza, username, culoare, tot.
          // Se goleste in /multumim, dupa ce serverul confirma plata.
          tineMinteComanda(result.order_id, result.order_key)
          window.location.href = result.payment_url
          return
        }
        // Fara plata online comanda e deja trimisa, deci cosul poate pleca.
        clear()
        setSent(true)
      } else {
        const error = await response.json().catch(() => null)
        alert(error?.message || 'A aparut o eroare. Incearca din nou.')
      }
    } catch (err) {
      console.error('Eroare detaliata:', err)
      alert('Nu am putut trimite comanda. Verifica conexiunea.')
    } finally {
      setSending(false)
    }
  }

  if (sent) {
    return (
      <div className="max-w-xl mx-auto px-6 pt-32 pb-28 text-center">
        <div className="spectrum-line mx-auto" style={{ width: '44px', marginBottom: '22px' }} />
        <h1 className="font-display text-3xl font-medium mb-3">Comanda a fost trimisa</h1>
        <p className="text-[#17181A]/60 text-[15px] mb-8">Te contactam in cel mult 24h pentru confirmare si detalii de livrare.</p>
        <button onClick={() => navigate('/')} className="cta-glow inline-block bg-[#17181A] text-white rounded-full px-7 py-3.5 text-[14px] font-medium">Inapoi la site</button>
      </div>
    )
  }

  if (!items.length) {
    return (
      <div className="max-w-xl mx-auto px-6 pt-32 pb-28 text-center">
        <div style={{ width: '64px', height: '64px', borderRadius: '20px', margin: '0 auto 22px', display: 'flex', alignItems: 'center', justifyContent: 'center', background: '#fff', border: '1px solid rgba(0,0,0,0.08)' }}>
          <svg width="26" height="26" viewBox="0 0 24 24" fill="none" stroke="#17181A" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M6 7h12l-1 13H7L6 7Z" /><path d="M9 7a3 3 0 0 1 6 0" /></svg>
        </div>
        <h1 className="font-display text-3xl font-medium mb-3">Cosul tau e gol</h1>
        <p className="text-[#17181A]/60 text-[15px] mb-8">Configureaza-ti oglinda si adaug-o in cos ca sa continui.</p>
        <button onClick={goConfigure} className="cta-glow inline-block bg-[#17181A] text-white rounded-full px-7 py-3.5 text-[14px] font-medium">Configureaza o oglinda</button>
      </div>
    )
  }

  return (
    <div className="max-w-5xl mx-auto px-5 sm:px-6 pt-28 pb-24">
      <div className="mb-8">
        <div style={{ display: 'flex', alignItems: 'center', gap: '12px', marginBottom: '12px' }}>
          <span className="spectrum-line" style={{ width: '30px' }} />
          <span style={{ fontSize: '11px', letterSpacing: '0.2em', textTransform: 'uppercase', color: 'rgba(23,24,26,0.5)', fontWeight: 500 }}>Cosul tau</span>
        </div>
        <h1 className="font-display text-3xl sm:text-4xl font-medium">{count} {count === 1 ? 'oglinda' : 'oglinzi'} in cos</h1>
      </div>

      <div className="grid lg:grid-cols-[1fr_360px] gap-8 items-start">
        {/* Items */}
        <div>
          <div className="rounded-2xl border border-black/10 bg-white divide-y divide-black/10 overflow-hidden">
            {items.map((item) => (
              <div key={item.id} className="flex gap-4 p-4 sm:p-5 items-center">
                <Thumb item={item} />
                <div className="flex-1 min-w-0">
                  <div className="font-medium text-[15px]">{item.modelName || 'Oglinda personalizata'}</div>
                  <div className="text-[13px] text-black/50 mt-1">{[item.materialName, item.sizeLabel, item.standLabel, item.standColorName ? `picioare ${item.standColorName.toLowerCase()}` : null].filter(Boolean).join(' · ')}</div>
                  <div className="flex items-center gap-1.5 text-[13px] text-black/60 mt-1.5">
                    <span style={{ width: '11px', height: '11px', borderRadius: '50%', background: item.ledHex || '#fff', border: '1px solid rgba(0,0,0,0.15)', display: 'inline-block' }} />
                    LED {item.ledName}{item.dark ? ' · fundal negru' : ''}
                  </div>
                  {item.material === 'sticla' && getGlassPackagingFee(item, form.judet) > 0 && (
                    <div className="text-[12px] text-black/45 mt-1.5 italic">
                      📦 Sticla nu glumeste la transport - o infofolim ca pe un ou de Paste, nu vrem cioburi la usa ta (+{getGlassPackagingFee(item, form.judet) * item.qty} RON cutie de protectie, adaugat la total).
                    </div>
                  )}
                </div>
                <div className="flex flex-col items-end gap-3 self-stretch justify-between">
                  <button type="button" onClick={() => removeItem(item.id)} aria-label="Elimina" className="text-black/30 hover:text-black/70 transition-colors">
                    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><line x1="5" y1="5" x2="19" y2="19" /><line x1="19" y1="5" x2="5" y2="19" /></svg>
                  </button>
                  <div className="font-display text-[17px] font-medium whitespace-nowrap">{item.price * item.qty} <span className="text-[12px] text-black/45 font-sans">RON</span></div>
                  <QtyStepper qty={item.qty} canInc={count < MAX_CART_MIRRORS} onDec={() => updateQty(item.id, item.qty - 1)} onInc={() => updateQty(item.id, item.qty + 1)} />
                </div>
              </div>
            ))}
          </div>
          {count < MAX_CART_MIRRORS ? (
            <button type="button" onClick={goConfigure} className="inline-flex items-center gap-1.5 text-[13px] text-[#17181A]/60 hover:text-[#17181A] transition-colors mt-4">
              <span style={{ fontSize: '16px', lineHeight: 1 }}>+</span> Adauga inca o oglinda
            </button>
          ) : (
            <p className="text-[13px] text-black/50 mt-4">
              Ai atins maximul de {MAX_CART_MIRRORS} oglinzi pe comanda. Pentru o comanda mai mare,
              suna-ne la <strong className="text-[#17181A]">0728 085 494</strong> si o facem impreuna.
            </p>
          )}
        </div>

        {/* Summary + delivery */}
        <div className="rounded-2xl border border-black/10 bg-white p-6 lg:sticky lg:top-24">
          <div className="spectrum-line" style={{ width: '32px', marginBottom: '18px' }} />
          <div className="space-y-2.5 text-[13.5px]">
            <div className="flex justify-between"><span className="text-black/55">Subtotal</span><span className="font-medium">{total} RON</span></div>
            {packagingCost > 0 && (
              <div className="flex justify-between">
                <span className="text-black/55">Cutie de protectie (sticla)</span>
                <span className="font-medium">{packagingCost} RON</span>
              </div>
            )}
            <div className="flex justify-between">
              <span className="text-black/55">Livrare</span>
              <span className={form.judet ? 'font-medium' : 'text-black/40'}>{form.judet ? `${shippingCost} RON` : 'selecteaza judetul'}</span>
            </div>
          </div>
          <div className="border-t border-black/10 mt-4 pt-4 flex items-baseline justify-between">
            <span className="text-[14px] font-medium">Total</span>
            <span className="font-display text-2xl font-medium">{grandTotal} <span className="text-[13px] text-black/45 font-sans">RON</span></span>
          </div>
          <p className="text-[11px] text-black/40 text-right mt-0.5">TVA inclus</p>

          <p className="text-[11px] uppercase tracking-[0.12em] text-black/40 font-medium mt-7 mb-3">Date de livrare</p>
          <div className="inline-flex rounded-full border border-black/12 p-0.5 mb-2.5">
            {[['pf', 'Persoana fizica'], ['pj', 'Firma']].map(([val, label]) => (
              <button
                key={val}
                type="button"
                onClick={() => setForm((f) => ({ ...f, customerType: val }))}
                className={'px-4 py-1.5 rounded-full text-[12px] font-medium transition-colors ' + (form.customerType === val ? 'bg-[#17181A] text-white' : 'text-black/50')}
              >
                {label}
              </button>
            ))}
          </div>
          <form onSubmit={handleSubmit} className="space-y-2">
            {form.customerType === 'pj' && (
              <>
                <label className="block">
                  <FieldLabel required>Denumire firma</FieldLabel>
                  <input value={form.companyName} onChange={set('companyName')} placeholder="denumire firma" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
                </label>
                <div className="grid grid-cols-2 gap-2">
                  <label className="block">
                    <FieldLabel required>CUI</FieldLabel>
                    <input value={form.cui} onChange={set('cui')} placeholder="CUI" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
                  </label>
                  <label className="block">
                    <FieldLabel required>Nr. Reg. Com.</FieldLabel>
                    <input value={form.regCom} onChange={set('regCom')} placeholder="nr. Reg. Com." required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
                  </label>
                </div>
              </>
            )}
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <FieldLabel required>Nume</FieldLabel>
                <input value={form.lastName} onChange={set('lastName')} placeholder="nume" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
              </label>
              <label className="block">
                <FieldLabel required>Prenume</FieldLabel>
                <input value={form.firstName} onChange={set('firstName')} placeholder="prenume" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
              </label>
            </div>
            {form.customerType === 'pj' && (
              <p className="text-[10.5px] text-black/40 -mt-1">Persoana de contact pentru livrare</p>
            )}
            <label className="block">
              <FieldLabel required>Telefon</FieldLabel>
              <input type="tel" value={form.phone} onChange={set('phone')} placeholder="telefon" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
            </label>
            <label className="block">
              <FieldLabel required>Email</FieldLabel>
              <input type="email" value={form.email} onChange={set('email')} placeholder="email" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
            </label>
            <div className="grid grid-cols-2 gap-2">
              <label className="block">
                <FieldLabel required>Judet</FieldLabel>
                <SearchableSelect
                  value={form.judet}
                  onChange={handleJudetChange}
                  options={JUDETE_OPTIONS}
                  placeholder="judet"
                  required
                />
              </label>
              <label className="block">
                <FieldLabel required>Localitate</FieldLabel>
                <SearchableSelect
                  value={form.localitate}
                  onChange={(val) => setForm((f) => ({ ...f, localitate: val }))}
                  options={localitatiOptions}
                  placeholder={form.judet ? 'localitate' : 'alege intai judetul'}
                  disabled={!form.judet}
                  required
                />
              </label>
            </div>
            <label className="block">
              <FieldLabel required>Adresa</FieldLabel>
              <input value={form.address} onChange={set('address')} placeholder="strada, numar" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
            </label>
            <label className="block">
              <FieldLabel>Reper</FieldLabel>
              <input value={form.reper} onChange={set('reper')} placeholder="ex: vis-a-vis de..., bloc, ap., interfon" className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
            </label>
            <label className="block">
              <FieldLabel required>Cod postal</FieldLabel>
              <input value={form.postcode} onChange={set('postcode')} placeholder="cod postal" required className="w-full rounded-lg border border-black/10 px-3 py-2.5 text-[13px] focus:outline-none focus:border-[#17181A]" />
            </label>
            <p className="text-[11px] uppercase tracking-[0.12em] text-black/40 font-medium pt-4 pb-1">Modalitate de plata</p>
            <div className="grid gap-2">
              {[
                ['card', 'Online cu cardul', 'Platesti acum, in siguranta, prin EuPlatesc.'],
                ['ramburs', 'Ramburs la livrare', 'Platesti curierului cand primesti oglinda.'],
              ].map(([val, titlu, explicatie]) => {
                const ales = form.paymentMethod === val
                return (
                  <button
                    key={val}
                    type="button"
                    onClick={() => setForm((f) => ({ ...f, paymentMethod: val }))}
                    aria-pressed={ales}
                    className={'w-full text-left rounded-xl border px-3.5 py-3 transition-colors ' + (ales ? 'border-[#17181A] bg-[#17181A]/[0.03]' : 'border-black/10 hover:border-black/25')}
                  >
                    <span className="flex items-center gap-2.5">
                      <span aria-hidden className={'inline-flex items-center justify-center rounded-full border flex-shrink-0 ' + (ales ? 'border-[#17181A]' : 'border-black/25')} style={{ width: '16px', height: '16px' }}>
                        {ales && <span style={{ width: '8px', height: '8px', borderRadius: '50%', background: '#17181A' }} />}
                      </span>
                      <span className="text-[13px] font-medium">{titlu}</span>
                    </span>
                    <span className="block text-[11.5px] text-black/45 mt-1 pl-[26px] leading-snug">{explicatie}</span>
                  </button>
                )
              })}
            </div>
            <label className="flex items-start gap-2 pt-1 text-[12px] text-black/60 leading-snug">
              <input type="checkbox" checked={acceptTerms} onChange={(e) => setAcceptTerms(e.target.checked)} required className="mt-0.5" />
              <span>
                Am citit si sunt de acord cu <Link to="/termeni-si-conditii" target="_blank" className="underline hover:text-[#17181A]">Termenii si conditiile</Link> si <Link to="/politica-de-retur" target="_blank" className="underline hover:text-[#17181A]">Politica de retur</Link>.
              </span>
            </label>
            <button type="submit" disabled={sending || !acceptTerms} className="cta-glow w-full bg-[#17181A] text-white rounded-full py-3.5 text-[14px] font-medium disabled:opacity-60 mt-1">
              {sending
                ? 'Se trimite...'
                : form.paymentMethod === 'ramburs'
                  ? 'Trimite comanda'
                  : 'Plateste ' + grandTotal + ' RON'}
            </button>
          </form>
          <div className="flex items-center justify-center gap-1.5 text-[11px] text-black/45 mt-3">
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="5" y="11" width="14" height="10" rx="2" /><path d="M8 11V7a4 4 0 0 1 8 0v4" /></svg>
            Plata securizata &nbsp;·&nbsp; Confirmare in 24h
          </div>
        </div>
      </div>
    </div>
  )
}
