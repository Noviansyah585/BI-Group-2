import { esc, showTip, hideTip, tipHtml } from '../components/tooltip.js';
import { isHidden } from '../data/aggregate.js';
import { fmtCompact, fmtDec1, fmtIdNum, fmtInt, fmtPct, fmtSigned } from '../utils/format.js';

const TARGET_KEY = {
  k1: 'k1_commercial_share',
  k2: 'k2_est_occupancy',
  k3: 'k3_est_revenue_mean',
  k4: 'k4_median_price',
  k5: 'k5_avg_availability',
  k6: 'k6_no_license_share',
};

const INFO_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"/><path d="M8 7.2v4.2M8 4.8h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

function evalTarget(tDef, currentVal, fmt) {
  if (!tDef) return { label: '', tone: 'neutral', glyph: '●', short: '', alert: false };
  if (tDef.mode === 'max') {
    const ok = currentVal != null && currentVal <= tDef.value;
    return {
      label: currentVal == null ? '' : ok ? 'Tercapai' : 'Belum tercapai',
      tone: currentVal == null ? 'neutral' : ok ? 'ok' : 'warn',
      glyph: currentVal == null ? '●' : ok ? '✓' : '▲',
      short: `maks. ${fmt(tDef.value)}`,
      alert: currentVal != null && !ok,
    };
  }
  if (tDef.mode === 'range') {
    let label = '';
    let tone = 'neutral';
    let glyph = '●';
    if (currentVal != null) {
      if (currentVal >= tDef.low && currentVal <= tDef.high) {
        label = 'Dalam rentang tipikal';
        tone = 'ok';
        glyph = '✓';
      } else if (currentVal > tDef.high) {
        label = 'Di atas rentang tipikal';
        tone = 'neutral';
        glyph = '↑';
      } else {
        label = 'Di bawah rentang tipikal';
        tone = 'neutral';
        glyph = '↓';
      }
    }
    return {
      label,
      tone,
      glyph,
      short: `${fmt(tDef.low)}–${fmt(tDef.high)}`,
      alert: false,
    };
  }
  return { label: '', tone: 'neutral', glyph: '●', short: '', alert: false };
}

/**
 * V0: 6 BAN (Big Ass Numbers) tipografi murni ala Tableau Vincent Vaseghi.
 * Nol pill/badge: status target M3 ditandai titik semantik 6px + 1 baris teks bersih.
 * Detail definisi, sensitivitas, dan model estimasi tersedia di popover ikon info.
 */
export function renderKpi(el, { now, all, filtered, meta, animateEnter = false }) {
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const cur = meta.currency_label;
  const p = meta.parameters;
  const [lo, hi] = p.REVIEW_RATE_SENSITIVITY;
  const targets = meta.targets || {};
  const hidden = isHidden(now.n, minN);
  const empty = now.n === 0;

  const pointDelta = (a, b) => (a == null || b == null ? null : (a - b) * 100);

  const items = [
    {
      key: 'k1',
      name: 'K1 Komersial',
      value: fmtPct(now.k1).replace('%', ''),
      unit: '%',
      delta: filtered ? `Toronto ${fmtPct(all.k1)} (${fmtSigned(pointDelta(now.k1, all.k1))} poin)` : '',
      target: evalTarget(targets[TARGET_KEY.k1], now.k1, fmtPct),
      info: () =>
        tipHtml(
          'K1 · Proporsi Listing Berpotensi Komersial (Hasil)',
          [
            ['Jumlah', `${fmtInt(now.nKomersial)} dari ${fmtInt(now.n)} listing`],
            ['Kriteria', `Rumah utuh, minimal ${p.HOST_MULTI_THRESHOLD} listing per host`],
            ['Target M3', `Maks. ${fmtPct(targets[TARGET_KEY.k1]?.value)} (P50 antarwilayah)`],
          ],
          'Indikator skala operasi komersial dari tipe kamar dan jumlah unit per host.',
        ),
    },
    {
      key: 'k2',
      estimate: true,
      name: 'K2 Okupansi',
      value: fmtPct(now.k2).replace('%', ''),
      unit: '%',
      delta: filtered ? `Toronto ${fmtPct(all.k2)} (${fmtSigned(pointDelta(now.k2, all.k2))} poin)` : '',
      target: evalTarget(targets[TARGET_KEY.k2], now.k2, fmtPct),
      info: () =>
        tipHtml(
          'K2 · Estimasi Okupansi (Hasil)',
          [
            ['Sensitivitas', `${fmtPct(now.k2Low)} sampai ${fmtPct(now.k2High)} (RR ${fmtIdNum(lo)}–${fmtIdNum(hi)})`],
            ['Model', `ulasan 12 bln / ${fmtIdNum(p.REVIEW_RATE)} x maks(${fmtInt(p.DEFAULT_STAY)}, min_nights) / 365`],
            ['Batas atas', `${fmtPct(p.OCC_CAP)} (asumsi Inside Airbnb)`],
            ['Pantauan M3', `${fmtPct(targets[TARGET_KEY.k2]?.low)} sampai ${fmtPct(targets[TARGET_KEY.k2]?.high)}`],
          ],
          'Dihitung memakai model asumsi Inside Airbnb dari aktivitas ulasan 12 bulan terakhir.',
        ),
    },
    {
      key: 'k3',
      estimate: true,
      name: 'K3 Pendapatan',
      value: fmtCompact(now.k3Mean),
      unit: `${cur}/listing`,
      delta: filtered && all.k3Total
        ? `Total ${fmtCompact(now.k3Total)} ${cur} (${fmtPct((now.k3Total || 0) / all.k3Total)} kota)`
        : `Total kota ${fmtCompact(now.k3Total)} ${cur}`,
      target: evalTarget(targets[TARGET_KEY.k3], now.k3Mean, (v) => `${fmtCompact(v)}`),
      targetSuffix: '/listing',
      info: () =>
        tipHtml(
          'K3 · Estimasi Pendapatan Tahunan (Hasil)',
          [
            ['Rata-rata / listing', `${fmtCompact(now.k3Mean)} ${cur} / tahun`],
            ['Total agregat', `${fmtCompact(now.k3Total)} ${cur} / tahun`],
            ['Listing valid', `${fmtInt(now.nRevenue)} (harga di atas 0 hingga ${fmtDec1(p.PRICE_CAP)} ${cur})`],
            ['Rumus', 'okupansi x 365 x harga tayang'],
            ['Pantauan M3', `${fmtCompact(targets[TARGET_KEY.k3]?.low)} sampai ${fmtCompact(targets[TARGET_KEY.k3]?.high)} ${cur} / listing`],
          ],
          'Perkiraan pendapatan tahunan dari model asumsi Inside Airbnb pada listing berharga valid.',
        ),
    },
    {
      key: 'k4',
      name: 'K4 Median Harga',
      value: fmtDec1(now.k4),
      unit: `${cur}/mlm`,
      delta: filtered ? `Toronto ${fmtDec1(all.k4)} (${fmtSigned(now.k4 != null && all.k4 != null ? now.k4 - all.k4 : null)})` : '',
      target: evalTarget(targets[TARGET_KEY.k4], now.k4, fmtDec1),
      info: () =>
        tipHtml(
          'K4 · Median Harga per Malam (Pendorong)',
          [
            ['Listing valid', `${fmtInt(now.nPrice)} (hingga ${fmtDec1(p.PRICE_CAP)} ${cur})`],
            ['Metode', `Aproksimasi histogram bin ${p.PRICE_BIN_WIDTH} ${cur}`],
            ['Pantauan M3', `${fmtDec1(targets[TARGET_KEY.k4]?.low)} sampai ${fmtDec1(targets[TARGET_KEY.k4]?.high)} ${cur}`],
          ],
          'Harga tayang per malam yang tercantum di halaman listing Airbnb.',
        ),
    },
    {
      key: 'k5',
      name: 'K5 Ketersediaan',
      value: fmtDec1(now.k5),
      unit: 'hr/thn',
      delta: filtered ? `Toronto ${fmtDec1(all.k5)} (${fmtSigned(now.k5 != null && all.k5 != null ? now.k5 - all.k5 : null)} hr)` : '',
      target: evalTarget(targets[TARGET_KEY.k5], now.k5, fmtDec1),
      info: () =>
        tipHtml(
          'K5 · Rata-rata Ketersediaan 365 Hari (Pendorong)',
          [
            ['Cakupan', `${fmtInt(now.n)} listing aktif`],
            ['Target M3', `Maks. ${fmtDec1(targets[TARGET_KEY.k5]?.value)} hari (P25 antarwilayah)`],
          ],
          'Jumlah hari terbuka di kalender mencakup malam yang mungkin dipesan maupun diblokir host.',
        ),
    },
    {
      key: 'k6',
      name: 'K6 Tanpa Lisensi',
      value: fmtPct(now.k6).replace('%', ''),
      unit: '%',
      delta: filtered ? `Toronto ${fmtPct(all.k6)} (${fmtSigned(pointDelta(now.k6, all.k6))} poin)` : '',
      target: evalTarget(targets[TARGET_KEY.k6], now.k6, fmtPct),
      info: () =>
        tipHtml(
          'K6 · Proporsi Tanpa Nomor Lisensi (Pendorong)',
          [
            ['Jumlah', `${fmtInt(now.nTanpaLisensi)} dari ${fmtInt(now.n)} listing`],
            ['Target M3', `Maks. ${fmtPct(targets[TARGET_KEY.k6]?.value)} (P25 antarwilayah)`],
          ],
          'Persentase listing yang kolom nomor lisensinya kosong pada potret Sep 2026.',
        ),
    },
  ];

  const infoMap = new Map(items.map((it) => [it.key, it.info]));

  el.innerHTML = items
    .map((it, idx) => {
      const estTag = it.estimate ? '<span class="kpi-est">Estimasi</span>' : '';
      const infoBtn = `<button type="button" class="kpi-info" data-info="${it.key}" aria-label="Detail ${esc(it.name)}">${INFO_SVG}</button>`;

      let bodyHtml;
      if (empty) {
        bodyHtml = '<p class="kpi-value is-muted">Kosong</p>';
      } else if (hidden) {
        bodyHtml = `<p class="kpi-value is-muted">n &lt; ${minN}</p>`;
      } else {
        const deltaHtml = it.delta ? `<p class="kpi-delta">${esc(it.delta)}</p>` : '';
        const targetShort = it.target.short ? `${it.target.short}${it.targetSuffix || ''}` : '';
        const statusHtml = it.target.label
          ? `<p class="kpi-meta"><span class="s-mark is-${it.target.tone}" aria-hidden="true">${it.target.glyph}</span><span class="kpi-meta-st">${esc(it.target.label)}</span><span class="kpi-meta-val">· ${esc(targetShort)}</span></p>`
          : '';
        bodyHtml = `<p class="kpi-value${it.target.alert ? ' is-alert' : ''}">${esc(it.value)}<small>${esc(it.unit)}</small></p>${deltaHtml}${statusHtml}`;
      }

      return `
        <article class="kpi-item${animateEnter ? ' is-boot' : ''}" style="--stagger:${idx}" aria-label="${esc(it.name)}">
          <div class="kpi-head">
            <h3 class="kpi-name">${esc(it.name)}${estTag}</h3>
            ${infoBtn}
          </div>
          ${bodyHtml}
        </article>`;
    })
    .join('');

  el.querySelectorAll('.kpi-info').forEach((btn) => {
    const fn = infoMap.get(btn.dataset.info);
    if (!fn) return;
    const show = () => showTip(fn(), btn);
    btn.addEventListener('mouseenter', show);
    btn.addEventListener('focus', show);
    btn.addEventListener('mouseleave', hideTip);
    btn.addEventListener('blur', hideTip);
  });
}
