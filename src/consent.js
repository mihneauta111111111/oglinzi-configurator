// Un singur loc care stie ce a ales vizitatorul despre cookie-uri. Il
// folosesc si banner-ul (ca sa salveze alegerea) si tracking.js (ca sa stie
// daca are voie sa incarce ceva). Tinute separat, cele doua ar ajunge
// inevitabil sa citeasca chei diferite si pixelul s-ar incarca fara acord.

const STORAGE_KEY = 'halo_cookie_consent'

// Versiunea creste cand se schimba CE anume incarcam. Oamenii care au apasat
// "Accepta toate" inainte au facut-o citind un banner care scria ca site-ul
// NU are cookie-uri de marketing. Acel acord nu acopera un pixel instalat
// ulterior - ar fi consimtamant pentru altceva decat ce se intampla acum.
// Ridicand versiunea, ii intrebam din nou, o singura data.
//
// 1 = doar stocare esentiala (cos), nimic de marketing
// 2 = Google Tag Manager + pixel Meta, incarcate doar cu acord
const CONSENT_VERSION = 2

export function readConsent() {
  try {
    const brut = JSON.parse(localStorage.getItem(STORAGE_KEY))
    if (!brut || brut.version !== CONSENT_VERSION) return null
    return brut.value === 'all' || brut.value === 'essential' ? brut.value : null
  } catch {
    // localStorage indisponibil (mod privat, setari stricte) - tratam ca
    // "nu stim", deci nu incarcam nimic de marketing.
    return null
  }
}

export function saveConsent(value) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify({
      value,
      version: CONSENT_VERSION,
      date: new Date().toISOString(),
    }))
  } catch {
    // Daca nu se poate salva, banner-ul reapare la refresh. Neplacut, dar
    // preferabil fata de a presupune un acord pe care nu-l putem dovedi.
  }
}

// Singura intrebare care conteaza pentru pixel.
export function marketingPermis() {
  return readConsent() === 'all'
}
