import { useEffect, useRef, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router-dom'
import { useCart } from './CartContext'
import { stareComanda, uitaComanda } from './api'
import { trimitePurchase } from './tracking'

// Numarul si cheia comenzii ajung aici in adresa, puse de WooCommerce dupa
// plata. Cheia e un cod lung generat de WooCommerce pentru fiecare comanda,
// care nu se poate ghici - fara ea serverul nu spune nimic despre comanda.
//
// Dar nici cu ea nu avem incredere in adresa: nu citim de acolo nici suma,
// nici daca s-a platit. Intrebam serverul si folosim ce spune el.

// EuPlatesc confirma plata printr-un apel direct catre server, separat de
// browser. Clientul poate ajunge aici inaintea acelui apel, deci intrebam de
// mai multe ori inainte sa tragem concluzia ca plata nu a trecut.
const INCERCARI = 12
const PAUZA_MS = 2500

export default function ThankYouPage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const { clear } = useCart()

  const id = params.get('comanda')
  const cheie = params.get('cheie')

  const [stare, setStare] = useState(id && cheie ? 'verific' : 'linkInvalid')
  const [comanda, setComanda] = useState(null)
  const raportat = useRef(false)
  const esteRamburs = comanda?.paymentMethod === 'ramburs'

  useEffect(() => {
    if (!id || !cheie) return
    let activ = true
    let incercari = 0

    async function verifica() {
      let date
      try {
        date = await stareComanda(id, cheie)
      } catch {
        // Nu am ajuns la server. Nu stim nimic, deci nu afirmam nimic - mai
        // incercam, ca la o confirmare intarziata.
        date = undefined
      }
      if (!activ) return

      if (date === null) {
        // Serverul a spus explicit: comanda nu exista sau cheia nu se potriveste.
        setStare('linkInvalid')
        return
      }

      if (date && date.paid) {
        setComanda(date)
        setStare('platit')
        uitaComanda()
        clear()
        // O singura raportare, chiar daca pagina se re-randeaza.
        if (!raportat.current) {
          raportat.current = true
          trimitePurchase(date, id)
        }
        return
      }

      incercari += 1
      if (incercari >= INCERCARI) {
        setComanda(date || null)
        setStare('neconfirmat')
        return
      }
      setTimeout(verifica, PAUZA_MS)
    }

    verifica()
    return () => { activ = false }
    // clear() vine din context si se schimba la fiecare randare; nu vrem sa
    // repornim verificarea din cauza lui.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, cheie])

  return (
    <div className="max-w-xl mx-auto px-6 pt-32 pb-28 text-center">
      <div className="spectrum-line mx-auto" style={{ width: '44px', marginBottom: '22px' }} />

      {stare === 'verific' && (
        <>
          {/* Titlu neutru: aici inca nu stim daca omul a platit cu cardul sau
              a ales ramburs, iar "confirmam plata" ar fi o minciuna pentru al
              doilea, care nu a platit nimic si nici nu trebuie sa plateasca. */}
          <h1 className="font-display text-3xl font-medium mb-3">Confirmam comanda</h1>
          <p className="text-[#17181A]/60 text-[15px] mb-8">
            Dureaza cateva secunde. Te rugam sa nu inchizi pagina.
          </p>
          <div aria-hidden className="mx-auto" style={{ width: '30px', height: '30px', border: '2px solid rgba(23,24,26,0.12)', borderTopColor: '#9B7BFF', borderRadius: '50%', animation: 'halo-spin 0.9s linear infinite' }} />
          <style>{'@keyframes halo-spin{to{transform:rotate(360deg)}}'}</style>
        </>
      )}

      {stare === 'platit' && (
        <>
          {/* La ramburs serverul raspunde tot "platit" - asa vede WooCommerce
              o comanda confirmata - dar omul nu a scos inca niciun ban. Daca
              i-am scrie "plata a fost confirmata", ar inchide pagina crezand
              ca a terminat si ar fi luat prin surprindere la usa. */}
          <h1 className="font-display text-3xl font-medium mb-3">
            {esteRamburs ? 'Comanda a fost inregistrata' : 'Plata a fost confirmata'}
          </h1>
          <p className="text-[#17181A]/60 text-[15px] mb-2">
            Multumim! Comanda <strong className="text-[#17181A]">#{id}</strong> e inregistrata si intra in productie.
          </p>
          {comanda?.total != null && (
            <p className="text-[#17181A]/60 text-[15px] mb-8">
              {esteRamburs ? (
                <>De plata la livrare: <strong className="text-[#17181A]">{comanda.total} RON</strong>, direct curierului. Ti-am trimis detaliile si pe email.</>
              ) : (
                <>Total achitat: <strong className="text-[#17181A]">{comanda.total} RON</strong>. Ti-am trimis confirmarea si pe email.</>
              )}
            </p>
          )}
          <p className="text-[#17181A]/50 text-[13.5px] mb-8">
            Te contactam in cel mult 24h pentru detaliile de livrare. Daca vrei sa ne scrii intre timp: <strong className="text-[#17181A]/70">0728 085 494</strong>.
          </p>
          <button onClick={() => navigate('/')} className="cta-glow inline-block bg-[#17181A] text-white rounded-full px-7 py-3.5 text-[14px] font-medium">
            Inapoi la site
          </button>
        </>
      )}

      {stare === 'neconfirmat' && (
        <>
          <h1 className="font-display text-3xl font-medium mb-3">Plata nu a fost confirmata inca</h1>
          <p className="text-[#17181A]/60 text-[15px] mb-3">
            Comanda <strong className="text-[#17181A]">#{id}</strong> exista, dar nu am primit inca confirmarea de la procesatorul de plati.
          </p>
          <p className="text-[#17181A]/60 text-[15px] mb-8">
            Daca ai platit, nu relua plata - confirmarea poate intarzia cateva minute si te anuntam pe email imediat ce ajunge. Daca plata a fost intrerupta, poti relua de mai jos.
          </p>
          <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
            {comanda?.payUrl && (
              <a href={comanda.payUrl} className="cta-glow inline-block bg-[#17181A] text-white rounded-full px-7 py-3.5 text-[14px] font-medium">
                Reia plata
              </a>
            )}
            <button onClick={() => navigate('/')} className="inline-block rounded-full px-7 py-3.5 text-[14px] font-medium border border-[#17181A]/20 hover:bg-[#17181A]/5 transition-colors">
              Inapoi la site
            </button>
          </div>
          <p className="text-[#17181A]/50 text-[13.5px] mt-8">
            Orice nelamurire: <strong className="text-[#17181A]/70">0728 085 494</strong>.
          </p>
        </>
      )}

      {stare === 'linkInvalid' && (
        <>
          <h1 className="font-display text-3xl font-medium mb-3">Link invalid</h1>
          <p className="text-[#17181A]/60 text-[15px] mb-8">
            Adresa aceasta nu corespunde unei comenzi. Daca tocmai ai platit si ai ajuns aici, suna-ne la <strong className="text-[#17181A]">0728 085 494</strong> si verificam imediat.
          </p>
          <button onClick={() => navigate('/')} className="cta-glow inline-block bg-[#17181A] text-white rounded-full px-7 py-3.5 text-[14px] font-medium">
            Inapoi la site
          </button>
        </>
      )}
    </div>
  )
}
