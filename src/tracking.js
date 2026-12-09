// Tot ce tine de masurarea campaniilor trece pe aici. Restul aplicatiei nu
// stie ce pixeli exista si nu trebuie sa stie: cheama trimite*() si atat.
//
// Nu montam pixelii direct, ci Google Tag Manager. Diferenta conteaza: cu
// GTM, persoana care se ocupa de reclame isi adauga si isi schimba singura
// etichetele (Meta, TikTok, Google) din interfata ei, fara acces la codul
// sau la gazduirea site-ului, si fara sa mai treaca prin noi la fiecare
// modificare. Noi ii dam un singur lucru: evenimente curate in dataLayer.
//
// Numele evenimentelor sunt EXACT cele standard Meta (PageView,
// ViewContent, AddToCart, InitiateCheckout), iar parametrii urmeaza aceeasi
// conventie (value, currency, content_ids, contents...), ca sa poata lega
// declansatoarele in GTM fara traduceri si fara ghicit.

import { marketingPermis } from './consent'

export const GTM_ID = 'GTM-MQ79PZBZ'

// Cat timp e false, site-ul chiar nu incarca nimic de marketing, iar
// banner-ul si politica de cookie-uri spun asta. Cand devine true, ambele
// texte se schimba singure (le citesc de aici), ca sa nu ramana pe site o
// promisiune care nu mai e adevarata.
export const MARKETING_ACTIV = true

let gtmIncarcat = false

function dl() {
  window.dataLayer = window.dataLayer || []
  return window.dataLayer
}

// Incarca GTM. Se cheama DOAR dupa ce vizitatorul a acceptat - politica de
// cookie-uri a site-ului promite explicit ca pixelii nu se incarca inainte
// de acord, deci nu folosim nici varianta "incarca acum, blocheaza dupa".
export function porneste() {
  if (!MARKETING_ACTIV || gtmIncarcat || !marketingPermis()) return
  if (typeof document === 'undefined') return
  gtmIncarcat = true

  dl().push({ 'gtm.start': Date.now(), event: 'gtm.js' })

  const s = document.createElement('script')
  s.async = true
  s.src = 'https://www.googletagmanager.com/gtm.js?id=' + GTM_ID
  document.head.appendChild(s)

  // Vizitatorul a ajuns aici inainte sa accepte, deci pagina curenta nu a
  // fost inca raportata. O raportam acum, ca prima lui pagina sa nu lipseasca.
  trimitePageView(window.location.pathname + window.location.search)
}

function trimite(nume, date) {
  if (!MARKETING_ACTIV || !marketingPermis()) return
  dl().push({ event: nume, ...date })
}

// --- Descrierea produsului, in forma asteptata de Meta -------------------
// Nu exista catalog de produse (oglinzile se configureaza, nu se aleg dintr-o
// lista), deci construim un identificator stabil din configuratia aleasa:
// aceeasi configuratie da mereu acelasi id, configuratii diferite dau id-uri
// diferite. Atat e nevoie ca sa se poata grupa rapoartele pe variante.
export function idProdus(item) {
  if (item.isBaby) return 'baby-halo'
  return ['halo', item.material, item.size, item.stand, item.led].filter(Boolean).join('-')
}

function continut(item, qty = 1) {
  return {
    content_type: 'product',
    content_ids: [idProdus(item)],
    content_name: [item.modelName, item.materialName, item.sizeLabel].filter(Boolean).join(' - '),
    contents: [{ id: idProdus(item), quantity: qty, item_price: item.price }],
    num_items: qty,
  }
}

// --- Evenimentele --------------------------------------------------------

export function trimitePageView(cale) {
  trimite('PageView', { page_path: cale })
}

// Vizitatorul a ajuns la configurator si vede o oglinda configurata.
export function trimiteViewContent(item) {
  trimite('ViewContent', { value: item.price, currency: 'RON', ...continut(item) })
}

export function trimiteAddToCart(item) {
  trimite('AddToCart', { value: item.price, currency: 'RON', ...continut(item) })
}

// A ajuns in cos cu produse - inceputul procesului de comanda.
export function trimiteInitiateCheckout(items, valoare) {
  trimite('InitiateCheckout', {
    value: valoare,
    currency: 'RON',
    content_type: 'product',
    content_ids: items.map(idProdus),
    contents: items.map((i) => ({ id: idProdus(i), quantity: i.qty, item_price: i.price })),
    num_items: items.reduce((n, i) => n + i.qty, 0),
  })
}

// Purchase. Se cheama DOAR din pagina de confirmare, si doar dupa ce
// serverul a raspuns ca acea comanda chiar e platita. Suma vine tot de la
// server: daca ar veni din adresa paginii, oricine ar putea deschide
// /multumim?total=50000 si ne-ar raporta o vanzare inventata - iar Meta ar
// invata din ea cui sa arate reclamele, cheltuind bugetul pe nimic.
export function trimitePurchase(dateServer, idComanda) {
  trimite('Purchase', {
    value: dateServer.total,
    currency: dateServer.currency || 'RON',
    order_id: String(idComanda),
    content_type: 'product',
    content_ids: dateServer.contentIds || [],
    num_items: dateServer.numItems || 0,
    // Acelasi identificator e trimis si de pe server (Conversions API), ca
    // Meta sa recunoasca cele doua raportari ca fiind aceeasi vanzare si sa
    // nu o numere de doua ori.
    event_id: 'order-' + idComanda,
  })
}
