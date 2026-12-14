// Passaggio dei dati dal quarto ufficiale all'arbitro: QR da telefono a telefono, senza rete né server.
// Il QR contiene lo stesso file del pulsante «Condividi», compresso: 'Q4.' + deflate in base64url.
import qrcode from '../vendor/qrcode.mjs';

const PREFISSO = 'Q4.';
const b64 = u8 => btoa(String.fromCharCode(...u8)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const unb64 = s => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), c => c.charCodeAt(0));
const pipe = async (bytes, stream) => new Uint8Array(await new Response(new Blob([bytes]).stream().pipeThrough(stream)).arrayBuffer());

export async function codifica(dati) {
  return PREFISSO + b64(await pipe(new TextEncoder().encode(JSON.stringify(dati)), new CompressionStream('deflate-raw')));
}

export async function decodifica(testo) {
  if (!testo?.startsWith(PREFISSO)) throw new Error('Questo QR non viene dal quarto ufficiale.');
  try { return JSON.parse(new TextDecoder().decode(await pipe(unb64(testo.slice(PREFISSO.length)), new DecompressionStream('deflate-raw')))); }
  catch { throw new Error('QR letto male: riprova avvicinando il telefono.'); }
}

// QR in SVG: scala con lo schermo e resta nitido.
export function qrSvg(testo) {
  const q = qrcode(0, 'M'); q.addData(testo, 'Byte'); q.make();
  return q.createSvgTag({ cellSize: 4, margin: 4, scalable: true, alt: 'QR per l\'arbitro' });
}

// QR a tutto schermo sopra la pagina, con Chiudi.
export function mostraQr(testo, titolo, nota) {
  const box = document.createElement('div');
  box.innerHTML = `<div class="dim"></div><div class="sheet" role="dialog" aria-label="${titolo}"><h2>${titolo}</h2><p class="hint">${nota}</p>
    <div class="qr">${qrSvg(testo)}</div><div class="row"><button type="button" class="btn" style="width:100%">Chiudi</button></div></div>`;
  const chiudi = () => { box.remove(); document.body.classList.remove('q4-aperto'); };
  box.querySelector('button').onclick = chiudi; box.querySelector('.dim').onclick = chiudi;
  document.body.append(box); document.body.classList.add('q4-aperto');
}

// Lettore con la fotocamera posteriore. BarcodeDetector dove c'è (Android), altrimenti jsQR (iPhone), caricato solo ora.
let jsQR = null;
const caricaJsQR = () => jsQR || (jsQR = new Promise((ok, ko) => {
  const s = Object.assign(document.createElement('script'), { src: 'vendor/jsQR.js' });
  s.onload = () => ok(window.jsQR); s.onerror = () => ko(new Error('Lettore QR non disponibile.'));
  document.head.append(s);
}));

export function scansiona() {
  return new Promise(async (fine, errore) => {
    const box = document.createElement('div');
    box.innerHTML = `<div class="dim"></div><div class="sheet scan" role="dialog" aria-label="Leggi il QR del quarto ufficiale">
      <h2>Inquadra il QR del quarto ufficiale</h2><p class="hint">Sul suo telefono: passo «Fine gara». Tieni il QR intero dentro il riquadro.</p>
      <div class="cam"><video playsinline muted></video></div><div class="row"><button type="button" class="btn" style="width:100%">Annulla</button></div></div>`;
    document.body.append(box); document.body.classList.add('q4-aperto');
    let stream = null, finito = false;
    const chiudi = (v, e) => {
      if (finito) return; finito = true;
      stream?.getTracks().forEach(t => t.stop()); box.remove(); document.body.classList.remove('q4-aperto');
      e ? errore(e) : fine(v);
    };
    box.querySelector('button').onclick = () => chiudi(null);
    box.querySelector('.dim').onclick = () => chiudi(null);
    try {
      stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment' }, audio: false });
      if (finito) return stream.getTracks().forEach(t => t.stop());
      const video = box.querySelector('video'); video.srcObject = stream; await video.play();
      const det = 'BarcodeDetector' in window && (await BarcodeDetector.getSupportedFormats()).includes('qr_code') ? new BarcodeDetector({ formats: ['qr_code'] }) : null;
      const lib = det ? null : await caricaJsQR();
      const cv = document.createElement('canvas'), cx = cv.getContext('2d', { willReadFrequently: true });
      const giro = async () => {
        if (finito) return;
        let testo = null;
        if (video.videoWidth) {
          if (det) testo = (await det.detect(video).catch(() => []))[0]?.rawValue;
          else {
            cv.width = video.videoWidth; cv.height = video.videoHeight; cx.drawImage(video, 0, 0);
            testo = lib(cx.getImageData(0, 0, cv.width, cv.height).data, cv.width, cv.height, { inversionAttempts: 'dontInvert' })?.data;
          }
        }
        if (testo) { navigator.vibrate?.(80); chiudi(testo); } else setTimeout(giro, 150);
      };
      giro();
    } catch (e) {
      chiudi(null, new Error(e?.name === 'NotAllowedError' ? 'Serve il permesso per la fotocamera: consentilo nelle impostazioni del browser, oppure usa «Apri il file».' : e?.message || 'Fotocamera non disponibile: usa «Apri il file».'));
    }
  });
}
