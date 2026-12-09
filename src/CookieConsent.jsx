import { useState } from 'react'
import { Link } from 'react-router-dom'
import { readConsent, saveConsent } from './consent'
import { MARKETING_ACTIV, porneste } from './tracking'

export default function CookieConsent() {
  // readConsent() intoarce null si cand alegerea e dintr-o versiune mai veche
  // a politicii - atunci banner-ul reapare, ca acordul sa fie dat pe ce se
  // intampla acum, nu pe ce scria pe site cand a fost apasat prima oara.
  const [visible, setVisible] = useState(() => readConsent() === null)

  function choose(value) {
    saveConsent(value)
    setVisible(false)
    // Pixelii se incarca abia acum, dupa acord - niciodata inainte.
    if (value === 'all') porneste()
  }

  if (!visible) return null

  return (
    <div
      role="dialog"
      aria-label="Preferinte cookie-uri"
      style={{
        position: 'fixed', left: 0, right: 0, bottom: 0, zIndex: 100,
        background: '#17181A', color: '#fff',
        boxShadow: '0 -8px 30px -10px rgba(0,0,0,0.4)',
      }}
    >
      <div className="max-w-6xl mx-auto px-5 sm:px-6 py-5 flex flex-col sm:flex-row items-center gap-4">
        <div className="spectrum-line hidden sm:block" style={{ width: '3px', height: '40px', flexShrink: 0 }} />
        <p className="text-[13px] text-white/70 leading-relaxed flex-1">
          Folosim cookie-uri/stocare locala esentiale pentru functionarea site-ului (ex: cosul de cumparaturi).{' '}
          {MARKETING_ACTIV
            ? 'Cu acordul tau folosim si cookie-uri de marketing (Meta/Facebook), ca sa masuram cat de bine functioneaza reclamele noastre. Nu se incarca daca alegi "Doar esentiale".'
            : 'Nu avem inca cookie-uri de analiza sau marketing active.'}{' '}
          <Link to="/politica-cookie" className="underline text-white hover:text-white/80">Detalii in Politica cookie</Link>.
        </p>
        <div className="flex items-center gap-2.5 flex-shrink-0">
          <button
            type="button"
            onClick={() => choose('essential')}
            className="rounded-full border border-white/25 px-4 py-2.5 text-[12.5px] font-medium text-white/80 hover:text-white hover:border-white/50 transition-colors"
          >
            Doar esentiale
          </button>
          <button
            type="button"
            onClick={() => choose('all')}
            className="cta-glow rounded-full bg-white text-[#17181A] px-5 py-2.5 text-[12.5px] font-medium"
          >
            Accepta toate
          </button>
        </div>
      </div>
    </div>
  )
}
