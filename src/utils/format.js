const nf0 = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 0 });
const nf1 = new Intl.NumberFormat('id-ID', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
const nfCompact = new Intl.NumberFormat('id-ID', { notation: 'compact', maximumFractionDigits: 1 });
const nfVar = new Intl.NumberFormat('id-ID', { maximumFractionDigits: 2 });

export const MONTHS_SHORT = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
export const MONTHS_LONG = [
  'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
  'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember',
];

const ok = (v) => v != null && Number.isFinite(v);

export const fmtInt = (v) => (ok(v) ? nf0.format(Math.round(v)) : '—');
export const fmtDec1 = (v) => (ok(v) ? nf1.format(v) : '—');
export const fmtPct = (ratio) => (ok(ratio) ? `${nf1.format(ratio * 100)}%` : '—');
export const fmtCompact = (v) => (ok(v) ? nfCompact.format(v) : '—');
export const fmtIdNum = (v) => (ok(v) ? nfVar.format(v) : '—');

/** Format sumbu Y ringkas bahasa Indonesia (mis. 5000 -> "5 rb", 0 -> "0"). */
export function fmtAxisCompact(v) {
  if (!ok(v)) return '';
  if (v === 0) return '0';
  const abs = Math.abs(v);
  if (abs >= 1e6) return `${nfVar.format(v / 1e6)} jt`;
  if (abs >= 1e3) return `${nfVar.format(v / 1e3)} rb`;
  return nf0.format(v);
}

/** Ubah angka format Inggris di catatan meta.json (mis. "22,050", "1630.54") ke format Indonesia alami. */
export function localizeMetaNote(text) {
  return String(text || '')
    .replace(/\(0 < price <= 1630\.54\)/g, '(harga di atas 0 sampai 1.630,54 CAD)')
    .replace(/84 > PRICE_CAP/g, '84 di atas batas harga')
    .replace(/\b(\d+)\.(\d{1,2})\b/g, '$1,$2')
    .replace(/\b(\d{1,3}(?:,\d{3})+)\b/g, (m) => m.replaceAll(',', '.'));
}

/** Selisih bertanda, mis. "+3,1" atau "−0,4" (tanda minus Unicode agar rata dengan angka). */
export function fmtSigned(v, formatter = fmtDec1) {
  if (!ok(v)) return '—';
  const body = formatter(Math.abs(v));
  if (Math.abs(v) < 1e-9) return body;
  return `${v > 0 ? '+' : '−'}${body}`;
}

/** "2025-08" → "Agu 2025" */
export function fmtYm(ym) {
  const [y, m] = ym.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]} ${y}`;
}

/** "2026-09-18" → "18 September 2026" */
export function fmtDateLong(iso) {
  const [y, m, d] = iso.split('-').map(Number);
  return `${d} ${MONTHS_LONG[m - 1]} ${y}`;
}

let animSuppressed = false;

/** Matikan sementara transisi D3 saat redraw akibat resize/collapse sidebar agar tidak berkedip. */
export function setAnimSuppressed(flag) {
  animSuppressed = Boolean(flag);
}

/** Durasi transisi D3 (0 ms bila sedang resize atau pengguna memilih prefers-reduced-motion). */
export function animMs(ms = 260) {
  if (animSuppressed) return 0;
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
    return 0;
  }
  return ms;
}
