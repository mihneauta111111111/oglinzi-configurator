import { useEffect } from 'react'
import { Routes, Route, useLocation } from 'react-router-dom'
import Navbar from './Navbar'
import Footer from './Footer'
import CookieConsent from './CookieConsent'
import HomePage from './HomePage'
import CartPage from './CartPage'
import ThankYouPage from './ThankYouPage'
import { StickyCta } from './LandingSections'
import { TermsPage, PrivacyPage, CookiePage, ReturnPage } from './LegalPages'
import { LEGAL_LINKS } from './legalRoutes'
import { porneste, trimitePageView } from './tracking'
import { useCart } from './CartContext'
import { comandaInAsteptare, stareComanda, uitaComanda } from './api'

const LEGAL_COMPONENTS = { terms: TermsPage, privacy: PrivacyPage, cookies: CookiePage, returns: ReturnPage }

function App() {
  const location = useLocation()
  const isHome = location.pathname === '/'
  const { clear } = useCart()

  // Reset scroll position when switching between pages
  useEffect(() => {
    window.scrollTo(0, 0)
  }, [location.pathname])

  // Vizitatorul care a acceptat deja la o vizita anterioara nu mai vede
  // banner-ul, deci nimeni nu ar mai chema porneste() - o facem aici.
  // Functia iese singura daca nu exista acord.
  useEffect(() => {
    porneste()
  }, [])

  // Cosul nu se mai goleste cand clientul pleaca la plata, ca sa-l
  // regaseasca intact daca plata esueaza. Dar daca plateste si inchide
  // pagina fara sa treaca pe /multumim, ar reveni pe site cu exact ce a
  // cumparat deja in cos - si ar putea comanda a doua oara. Deci la fiecare
  // pornire verificam daca ultima comanda lasata in asteptare s-a platit
  // intre timp, si abia atunci golim.
  useEffect(() => {
    const inAsteptare = comandaInAsteptare()
    if (!inAsteptare) return
    let activ = true
    stareComanda(inAsteptare.id, inAsteptare.cheie)
      .then((date) => {
        if (!activ || !date) return
        if (date.paid) {
          uitaComanda()
          clear()
        }
      })
      .catch(() => {
        // Serverul nu raspunde: lasam cosul in pace si incercam data viitoare.
      })
    return () => { activ = false }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  // Site-ul fiind o aplicatie cu o singura pagina, navigarea nu reincarca
  // browserul: fara linia asta s-ar inregistra o singura vizualizare per
  // sesiune, oricate pagini ar parcurge omul.
  useEffect(() => {
    trimitePageView(location.pathname + location.search)
  }, [location.pathname, location.search])

  return (
    <div className="min-h-screen bg-[#ECEEF0] text-[#17181A]">
      <Navbar />
      <Routes>
        <Route path="/" element={<HomePage />} />
        <Route path="/cos" element={<CartPage />} />
        <Route path="/multumim" element={<ThankYouPage />} />
        {LEGAL_LINKS.map(({ id, path }) => {
          const Component = LEGAL_COMPONENTS[id]
          return <Route key={path} path={path} element={<Component />} />
        })}
      </Routes>
      <Footer />
      {isHome && <div className="md:hidden" style={{ height: '66px', background: '#17181A' }} />}
      {isHome && <StickyCta />}
      <CookieConsent />
    </div>
  )
}

export default App
