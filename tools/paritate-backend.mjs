// Verifica faptul cel mai periculos din acest proiect: preturile, livrarea si
// taxa de cutie exista scrise de DOUA ori - o data in JavaScript, pentru ce
// vede clientul pe ecran, si o data in PHP, pentru ce plateste efectiv. Daca
// cele doua se desincronizeaza, omul vede o suma si i se ia alta, iar nimic
// din aplicatie nu se plange - comanda trece, plata trece, si afli de la
// client.
//
// Unealta compara cele doua implementari pe TOATE combinatiile posibile:
// fiecare judet x fiecare model x material x marime x stander x culoare LED.
//
// Rulare:   node tools/paritate-backend.mjs [cale/catre/halo-quote-request.php]
//
// Nu face parte din site - Vite construieste doar src/. Sta aici fiindca
// scripturile temporare s-au pierdut de trei ori intre sesiuni de lucru.

import { readFileSync, writeFileSync, existsSync, mkdtempSync, rmSync } from 'node:fs'
import { execFileSync } from 'node:child_process'
import { tmpdir } from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

import { JUDET_TIERS, getShippingFeeForItem, getGlassPackagingFee } from '../src/shipping.js'

const AICI = path.dirname(fileURLToPath(import.meta.url))
const RADACINA = path.join(AICI, '..')

const PLUGIN = process.argv[2] || 'C:/Users/mihne/Local Sites/halomirrors/app/public/wp-content/plugins/halo-quote-request/halo-quote-request.php'

const PHP = [
  'C:/Users/mihne/AppData/Roaming/Local/lightning-services/php-8.2.29+0/bin/win64/php.exe',
  'php',
].find((p) => p === 'php' || existsSync(p))

if (!existsSync(PLUGIN)) {
  console.error('Nu gasesc plugin-ul PHP la:\n  ' + PLUGIN + '\nDa-i calea ca prim argument.')
  process.exit(2)
}

const sursaPhp = readFileSync(PLUGIN, 'utf8')
const sursaConfigurator = readFileSync(path.join(RADACINA, 'src/MirrorConfigurator.jsx'), 'utf8')
const sursaTracking = readFileSync(path.join(RADACINA, 'src/tracking.js'), 'utf8')

// --- extragere din sursa ---------------------------------------------------
// Taie o acolada echilibrata incepand de la o ancora, ca sa luam exact
// definitia ceruta si nimic din ce urmeaza dupa ea.
function bucataEchilibrata(sursa, ancora, deschis = '{', inchis = '}') {
  const start = sursa.indexOf(ancora)
  if (start < 0) throw new Error('nu gasesc in sursa: ' + ancora)
  let i = sursa.indexOf(deschis, start)
  let adanc = 0
  for (let j = i; j < sursa.length; j++) {
    if (sursa[j] === deschis) adanc++
    else if (sursa[j] === inchis) {
      adanc--
      if (adanc === 0) return sursa.slice(i, j + 1)
    }
  }
  throw new Error('paranteze nebalansate dupa: ' + ancora)
}

const valoareJs = (sursa, ancora) => new Function('return ' + bucataEchilibrata(sursa, ancora))()

const PRICES = valoareJs(sursaConfigurator, 'const PRICES = ')
const PRICES_NO_LED = valoareJs(sursaConfigurator, 'const PRICES_NO_LED = ')
const LED_COLORS = new Function('return ' + bucataEchilibrata(sursaConfigurator, 'const LED_COLORS = ', '[', ']'))()
const BABY_PRICE = Number(sursaConfigurator.match(/const BABY_PRICE = (\d+)/)[1])

// idProdus() din tracking.js, luata ca atare: identificatorul trimis catre
// Meta din browser trebuie sa fie acelasi cu cel scris de server pe comanda.
const idProdus = new Function('item', bucataEchilibrata(sursaTracking, 'export function idProdus(item)').slice(1, -1))

// --- bancul PHP ------------------------------------------------------------
function functiePhp(nume) {
  const start = sursaPhp.indexOf('function ' + nume + '(')
  if (start < 0) throw new Error('nu gasesc functia PHP: ' + nume)
  let adanc = 0
  for (let j = sursaPhp.indexOf('{', start); j < sursaPhp.length; j++) {
    if (sursaPhp[j] === '{') adanc++
    else if (sursaPhp[j] === '}') {
      adanc--
      if (adanc === 0) return sursaPhp.slice(start, j + 1)
    }
  }
  throw new Error('acolade nebalansate la functia PHP: ' + nume)
}

const functii = [
  'halo_resolve_spec', 'halo_judet_tier', 'halo_normalize_localitate',
  'halo_authoritative_shipping_fee', 'halo_authoritative_packaging_fee',
  'halo_content_id', 'halo_payment_method',
].map(functiePhp).join('\n\n')

const harness = `<?php
// Stub minim: singura functie WordPress folosita de codul extras.
function remove_accents($s) {
  return strtr($s, array(
    "\\xC5\\x9F"=>'s', "\\xC8\\x99"=>'s', "\\xC5\\xA3"=>'t', "\\xC8\\x9B"=>'t',
    "\\xC4\\x83"=>'a', "\\xC3\\xA2"=>'a', "\\xC3\\xAE"=>'i',
  ));
}
function sanitize_text_field($s) { return trim(strip_tags((string) $s)); }

${functii}

$intrare = json_decode(file_get_contents($argv[1]), true);
$iesire = array();
foreach ($intrare as $caz) {
  $spec = halo_resolve_spec($caz['item']);
  if ($spec === null) { $iesire[] = null; continue; }
  $iesire[] = array(
    'pret'     => $spec['price'],
    'livrare'  => halo_authoritative_shipping_fee($spec, $caz['judet'], $caz['localitate']),
    'cutie'    => halo_authoritative_packaging_fee($spec, $caz['judet']),
    'id'       => halo_content_id($spec),
  );
}
echo json_encode($iesire);
`

// --- construirea cazurilor -------------------------------------------------
const JUDETE = Object.keys(JUDET_TIERS)
const MATERIALE = ['sticla', 'plexi']
const MARIMI = ['S', 'M', 'L', 'XL']
const STANDERE = ['no', 'yes']
const LEDURI = LED_COLORS.map((c) => c.id)
// Scrierile reale ale numelui orasului, asa cum pot veni din lista de
// localitati (SIRUTA foloseste s-cedila, nu s-virgula) sau tastate de om.
const LOCALITATI = ['Pitesti', 'PITESTI', ' pitesti ', 'Pite\u015fti', 'Pite\u0219ti', 'Mioveni', '']

const cazuri = []
const asteptatJs = []

function pretJs(item) {
  if (item.isBaby) return BABY_PRICE
  const tabel = item.led === 'none' ? PRICES_NO_LED : PRICES
  const extra = LED_COLORS.find((c) => c.id === item.led)?.extra || 0
  return tabel[item.material][item.stand][item.size] + extra
}

function adauga(item, judet, localitate) {
  cazuri.push({ item, judet, localitate })
  asteptatJs.push({
    pret: pretJs(item),
    livrare: getShippingFeeForItem(item, judet, localitate),
    cutie: getGlassPackagingFee(item, judet),
    id: idProdus(item),
  })
}

for (const judet of JUDETE) {
  for (const localitate of (judet === 'arges' ? LOCALITATI : [''])) {
    adauga({ isBaby: true, qty: 1 }, judet, localitate)
    for (const material of MATERIALE) {
      for (const size of MARIMI) {
        for (const stand of STANDERE) {
          for (const led of LEDURI) {
            adauga({ isBaby: false, material, size, stand, led, qty: 1 }, judet, localitate)
          }
        }
      }
    }
  }
}

// --- rulare ----------------------------------------------------------------
const dir = mkdtempSync(path.join(tmpdir(), 'paritate-'))
const fHarness = path.join(dir, 'harness.php')
const fCazuri = path.join(dir, 'cazuri.json')
writeFileSync(fHarness, harness)
writeFileSync(fCazuri, JSON.stringify(cazuri))

let dinPhp
try {
  dinPhp = JSON.parse(execFileSync(PHP, [fHarness, fCazuri], { encoding: 'utf8', maxBuffer: 64 * 1024 * 1024 }))
} finally {
  rmSync(dir, { recursive: true, force: true })
}

const difere = { pret: 0, livrare: 0, cutie: 0, id: 0 }
const exemple = []
let maxLivrare = 0
let maxCutie = 0

for (let i = 0; i < cazuri.length; i++) {
  const js = asteptatJs[i]
  const php = dinPhp[i]
  maxLivrare = Math.max(maxLivrare, js.livrare)
  maxCutie = Math.max(maxCutie, js.cutie)
  if (!php) {
    difere.pret++
    exemple.push('PHP a refuzat o configuratie valida: ' + JSON.stringify(cazuri[i]))
    continue
  }
  for (const cheie of ['pret', 'livrare', 'cutie']) {
    if (Math.abs(js[cheie] - php[cheie]) > 0.001) {
      difere[cheie]++
      if (exemple.length < 8) exemple.push(`${cheie}: browser=${js[cheie]} server=${php[cheie]}  ${JSON.stringify(cazuri[i])}`)
    }
  }
  if (js.id !== php.id) {
    difere.id++
    if (exemple.length < 8) exemple.push(`identificator: browser=${js.id} server=${php.id}`)
  }
}

const rgbExtra = LED_COLORS.find((c) => c.id === 'rgb')?.extra

console.log('cazuri comparate        : ' + cazuri.length)
console.log('diferente pret          : ' + difere.pret)
console.log('diferente livrare       : ' + difere.livrare)
console.log('diferente cutie         : ' + difere.cutie)
console.log('diferente identificator : ' + difere.id + '   (browser vs server)')
console.log('livrare maxima          : ' + maxLivrare + ' lei')
console.log('cutie maxima            : ' + maxCutie + ' lei')
console.log('supliment RGB           : ' + rgbExtra + ' lei')

// Metoda de plata: serverul nu are voie sa accepte nimic in afara de cele
// doua valori cunoscute, oricat de creativ ar fi ce vine din browser.
const probePlata = [
  [{ paymentMethod: 'ramburs' }, 'ramburs'],
  [{ paymentMethod: 'card' }, 'card'],
  [{}, 'card'],
  [{ paymentMethod: '' }, 'card'],
  [{ paymentMethod: 'RAMBURS' }, 'card'],
  [{ paymentMethod: 'gratis' }, 'card'],
  [{ paymentMethod: ' ramburs' }, 'ramburs'],
]
const dirPlata = mkdtempSync(path.join(tmpdir(), 'plata-'))
const fPlata = path.join(dirPlata, 'plata.php')
writeFileSync(fPlata, `<?php
function sanitize_text_field($s) { return trim(strip_tags((string) $s)); }
${functiePhp('halo_payment_method')}
$in = json_decode(file_get_contents($argv[1]), true);
$out = array();
foreach ($in as $d) { $out[] = halo_payment_method($d); }
echo json_encode($out);
`)
const fPlataIn = path.join(dirPlata, 'in.json')
writeFileSync(fPlataIn, JSON.stringify(probePlata.map((p) => p[0])))
let rezPlata
try {
  rezPlata = JSON.parse(execFileSync(PHP, [fPlata, fPlataIn], { encoding: 'utf8' }))
} finally {
  rmSync(dirPlata, { recursive: true, force: true })
}

console.log('\nmetoda de plata, din ce trimite browserul:')
let plataOk = true
probePlata.forEach(([intrare, asteptat], i) => {
  const ok = rezPlata[i] === asteptat
  if (!ok) plataOk = false
  console.log(`  ${ok ? 'ok  ' : 'NU  '}${JSON.stringify(intrare).padEnd(32)} -> ${rezPlata[i]}`)
})

const totalDiferente = Object.values(difere).reduce((a, b) => a + b, 0)
if (exemple.length) {
  console.log('\nprimele diferente:')
  for (const e of exemple) console.log('  ' + e)
}
console.log('')
const bine = totalDiferente === 0 && plataOk
console.log(bine ? '>>> JS SI PHP SUNT IDENTICE' : '>>> ATENTIE: BROWSERUL SI SERVERUL NU SPUN ACELASI LUCRU')
process.exit(bine ? 0 : 1)
