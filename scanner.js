// Barcode-Scanner: native BarcodeDetector (Android/Chrome), sonst ZXing (iPhone/Safari)
const ZXING_URL = 'https://unpkg.com/@zxing/library@0.21.3/umd/index.min.js';
const FORMATS = ['ean_13', 'ean_8', 'upc_a', 'upc_e'];

let stream = null;
let timer = null;
let reader = null;
let active = false;

function loadZxing() {
  if (window.ZXing) return Promise.resolve();
  return new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = ZXING_URL;
    s.onload = resolve;
    s.onerror = () => reject(new Error('Scanner-Bibliothek konnte nicht geladen werden (offline?)'));
    document.head.appendChild(s);
  });
}

async function nativeSupported() {
  if (!('BarcodeDetector' in window)) return false;
  try {
    const supported = await window.BarcodeDetector.getSupportedFormats();
    return FORMATS.some((f) => supported.includes(f));
  } catch {
    return false;
  }
}

export async function startScanner(video, onCode) {
  stopScanner();
  active = true;
  let done = false;
  const hit = (code) => {
    if (done || !active) return;
    done = true;
    stopScanner();
    onCode(code);
  };

  if (await nativeSupported()) {
    const detector = new window.BarcodeDetector({ formats: FORMATS });
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'environment', width: { ideal: 1280 } },
      audio: false,
    });
    if (!active) return stopScanner();
    video.srcObject = stream;
    await video.play();
    const loop = async () => {
      if (!active) return;
      try {
        const codes = await detector.detect(video);
        if (codes.length) return hit(codes[0].rawValue);
      } catch { /* Frame noch nicht bereit */ }
      timer = setTimeout(loop, 150);
    };
    loop();
    return;
  }

  await loadZxing();
  if (!active) return;
  const hints = new Map();
  const ZX = window.ZXing;
  hints.set(ZX.DecodeHintType.POSSIBLE_FORMATS, [
    ZX.BarcodeFormat.EAN_13, ZX.BarcodeFormat.EAN_8, ZX.BarcodeFormat.UPC_A, ZX.BarcodeFormat.UPC_E,
  ]);
  reader = new ZX.BrowserMultiFormatReader(hints, 200);
  await reader.decodeFromConstraints(
    { video: { facingMode: 'environment' }, audio: false },
    video,
    (result) => { if (result) hit(result.getText()); }
  );
}

export function stopScanner() {
  active = false;
  clearTimeout(timer);
  if (reader) { try { reader.reset(); } catch { /* ignore */ } reader = null; }
  if (stream) { stream.getTracks().forEach((t) => t.stop()); stream = null; }
}
