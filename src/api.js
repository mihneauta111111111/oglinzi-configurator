// Adresa backend-ului WordPress. Era scrisa direct in CartPage; de cand o
// foloseste si pagina de confirmare, sta intr-un singur loc.
export const API_URL = import.meta.env.VITE_API_URL || 'http://halomirrors.local'

// Comanda pentru care clientul tocmai a plecat la plata. O tinem ca sa stim,
// la intoarcere, ce comanda sa verificam - si ca sa nu golim cosul inainte sa
// fie confirmata plata. Daca omul abandoneaza la EuPlatesc sau ii e refuzat
// cardul, se intoarce si gaseste cosul intact, in loc sa reconfigureze totul
// de la zero.
const CHEIE_IN_ASTEPTARE = 'halo_comanda_in_asteptare'

export function tineMinteComanda(id, cheie) {
  try {
    localStorage.setItem(CHEIE_IN_ASTEPTARE, JSON.stringify({ id, cheie, date: Date.now() }))
  } catch {
    // Fara localStorage pierdem doar golirea automata a cosului la intoarcere.
  }
}

export function comandaInAsteptare() {
  try {
    const b = JSON.parse(localStorage.getItem(CHEIE_IN_ASTEPTARE))
    if (!b || !b.id || !b.cheie) return null
    // Mai vechi de o zi: plata aia nu se mai intampla.
    if (Date.now() - (b.date || 0) > 24 * 60 * 60 * 1000) {
      uitaComanda()
      return null
    }
    return b
  } catch {
    return null
  }
}

export function uitaComanda() {
  try {
    localStorage.removeItem(CHEIE_IN_ASTEPTARE)
  } catch {
    // ignorat
  }
}

// Intreaba serverul daca o comanda e chiar platita. Suma vine tot de la
// server, niciodata din adresa paginii: altfel oricine ar putea deschide
// /multumim?total=50000 si ne-ar raporta o vanzare inventata, otravind exact
// datele pe baza carora Meta decide cum cheltuie bugetul de reclame.
// Intoarce datele comenzii; null inseamna ca serverul a spus limpede ca nu
// exista asa ceva (comanda inexistenta sau cheie gresita). Orice alta
// problema - retea cazuta, server picat - arunca, si NU se confunda cu null:
// altfel cineva care tocmai a platit ar vedea "link invalid" la o palpaire de
// internet, exact in momentul in care are cea mai mare nevoie de liniste.
export async function stareComanda(id, cheie) {
  const u = new URL(API_URL + '/wp-json/halo/v1/order-status')
  u.searchParams.set('comanda', id)
  u.searchParams.set('cheie', cheie)
  const r = await fetch(u, { headers: { Accept: 'application/json' } })
  if (r.status === 404) return null
  if (!r.ok) throw new Error('order-status a raspuns ' + r.status)
  return r.json()
}
