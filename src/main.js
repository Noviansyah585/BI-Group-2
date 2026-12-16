import { esc, hideTip, showTip, tipHtml } from './components/tooltip.js';
import { filterCube, groupTotals, isHidden, kpiValues, totals } from './data/aggregate.js';
import { hasTabData, loadInitial, loadTabData } from './data/loader.js';
import { makeMetrics, METRIC_ORDER } from './data/metrics.js';
import { renderKpi } from './panels/v0Kpi.js';
import { createReviewsPanel } from './panels/v1Reviews.js';
import { createMapPanel } from './panels/v2Map.js';
import { createRankPanel } from './panels/v3Rank.js';
import { createHostPanel } from './panels/v4Hosts.js';
import { createPricePanel } from './panels/v5Price.js';
import { createAvailabilityPanel } from './panels/v6Availability.js';
import { createLicensePanel } from './panels/v7License.js';
import { createCompositionPanel } from './panels/v8Treemap.js';
import { createPriceOccPanel } from './panels/v10PriceOcc.js';
import { createDataQualityPanel } from './panels/vDataQuality.js';
import {
  getState,
  hasActiveFilters,
  hasCubeFilters,
  initState,
  resetFilters,
  setState,
  subscribe,
  toggleHostSegment,
  toggleNeighbourhood,
} from './state/store.js';
import { fmtDec1, fmtInt, fmtPct, localizeMetaNote, setAnimSuppressed } from './utils/format.js';
import { HOST_LABEL, HOST_ORDER, ROOM_ORDER } from './utils/palette.js';

const TAB_ORDER = ['ringkasan', 'komersial', 'ekonomi', 'lisensi'];

const TAB_INFO = {
  ringkasan: {
    title: 'Tab 1 · Ringkasan & Tren (Executive Overview)',
    rows: [
      ['KPI dibahas', 'K1, K2 (Est.), K4, K6 & Tren'],
      ['Tujuan', 'T1–T2 · Sebaran spasial & arah permintaan'],
      ['Panel', 'V2 Peta, V3 Peringkat, V1 Tren Ulasan'],
    ],
    note: 'Menjawab: di wilayah mana listing komersial terkonsentrasi dan bagaimana tren aktivitas ulasan dari waktu ke waktu?',
  },
  komersial: {
    title: 'Tab 2 · Host & Hubungan (Analytical View)',
    rows: [
      ['KPI dibahas', 'K1, K2 (Est.), K3 (Est.), K4'],
      ['Tujuan', 'T1–T2 · Segmentasi host & pola harga-okupansi'],
      ['Panel', 'V4 Konsentrasi Host, V10 Heatmap Harga x Okupansi'],
    ],
    note: 'Menjawab: seberapa besar porsi unit & pendapatan dikuasai host multi-listing, serta di kisaran harga mana okupansi paling padat?',
  },
  ekonomi: {
    title: 'Tab 3 · Harga & Ketersediaan (Analytical View)',
    rows: [
      ['KPI dibahas', 'K4 Median Harga, K5 Ketersediaan 365 Hr'],
      ['Tujuan', 'T3–T4 · Penetapan harga & komitmen ketersediaan'],
      ['Panel', 'V5 Distribusi Harga, V6 Ketersediaan 365 Hari'],
    ],
    note: 'Menjawab: bagaimana perbedaan harga tipikal antar tipe kamar dan tipe mana yang dibuka 90+ hingga 180+ hari?',
  },
  lisensi: {
    title: 'Tab 4 · Lisensi & Diagnostik (Detail / Diagnostic)',
    rows: [
      ['KPI dibahas', 'K6 Tanpa Nomor Lisensi & Kualitas Data'],
      ['Tujuan', 'T5 · Kelengkapan registrasi STR & validitas ETL'],
      ['Panel', 'V7 Status Lisensi, V8 Properti, Kualitas Integrasi'],
    ],
    note: 'Menjawab: segmen mana yang paling banyak belum mencantumkan nomor lisensi, properti apa yang dominan, dan seberapa bersih integrasi datanya?',
  },
};

const dom = {
  shell: document.getElementById('app-shell'),
  sidebar: document.getElementById('sidebar'),
  btnSidebar: document.getElementById('btn-sidebar'),
  workspace: document.getElementById('konten'),
  banners: document.getElementById('banners'),
  facts: document.getElementById('masthead-facts'),
  error: document.getElementById('app-error'),
  selRoom: document.getElementById('sel-room'),
  selHost: document.getElementById('sel-host'),
  selNb: document.getElementById('sel-nb'),
  clrRoom: document.getElementById('clr-room'),
  clrHost: document.getElementById('clr-host'),
  clrNb: document.getElementById('clr-nb'),
  filterCount: document.getElementById('filter-count'),
  btnReset: document.getElementById('btn-reset'),
  insightBar: document.getElementById('insight-bar'),
  insightWrap: document.getElementById('insight-wrap'),
  insight: document.getElementById('insight-headline'),
  btnTargets: document.getElementById('btn-targets'),
  btnKpiToggle: document.getElementById('btn-kpi-toggle'),
  targetsWrap: document.getElementById('targets-wrap'),
  targetsDrawer: document.getElementById('targets-drawer'),
  kpiWrap: document.getElementById('kpi-wrap'),
  kpiSection: document.getElementById('kpi-section'),
  kpi: document.getElementById('kpi'),
  footerAttr: document.getElementById('footer-attr'),
  footerSource: document.getElementById('footer-source'),
  footerNotes: document.getElementById('footer-notes'),
  navTabs: [...document.querySelectorAll('.nav-item[data-tab]')],
  views: {
    ringkasan: document.getElementById('view-ringkasan'),
    komersial: document.getElementById('view-komersial'),
    ekonomi: document.getElementById('view-ekonomi'),
    lisensi: document.getElementById('view-lisensi'),
  },
  panels: {
    v1: document.getElementById('panel-v1'),
    v2: document.getElementById('panel-v2'),
    v3: document.getElementById('panel-v3'),
    v4: document.getElementById('panel-v4'),
    v5: document.getElementById('panel-v5'),
    v6: document.getElementById('panel-v6'),
    v7: document.getElementById('panel-v7'),
    v8: document.getElementById('panel-v8'),
    v10: document.getElementById('panel-v10'),
    quality: document.getElementById('panel-quality'),
  },
};

let app = null;

function showSkeletons() {
  dom.kpi.innerHTML = Array.from({ length: 6 }, () => '<div class="skeleton" style="min-height:78px" aria-hidden="true"></div>').join('');
  Object.values(dom.panels).forEach((el) => {
    el.innerHTML = '<div class="skeleton" style="min-height:320px" aria-hidden="true"></div>';
  });
}

function showError(err) {
  dom.error.hidden = false;
  dom.error.innerHTML = `
    <strong>Gagal memuat berkas data di <code>public/data/</code>.</strong>
    <div>${esc(err?.message || 'Periksa apakah seluruh berkas JSON hasil pipeline tersedia.')}</div>
    <button type="button" class="btn" id="btn-retry">Muat ulang</button>
  `;
  const btn = document.getElementById('btn-retry');
  if (btn) btn.addEventListener('click', boot);
  dom.kpi.innerHTML = '';
  Object.values(dom.panels).forEach((el) => (el.innerHTML = ''));
}

function renderChrome(meta) {
  dom.banners.innerHTML = meta.mock
    ? '<div class="banner" role="status"><div class="wrap">DATA CONTOH (MOCK): angka pada tampilan ini bukan data nyata Inside Airbnb Toronto.</div></div>'
    : '';

  const revSpan = meta.reviews_period
    ? `${meta.reviews_period.from.slice(0, 4)}–${meta.reviews_period.to.slice(0, 4)}`
    : '—';

  dom.facts.innerHTML = `
    <p class="sidebar-meta-line"><b>Sep 2026</b> · ${esc(fmtInt(meta.source_rows?.listings))} listing · ${esc(meta.currency_label)}</p>
    <p class="sidebar-meta-line">${esc(fmtInt(meta.source_rows?.reviews_summary))} ulasan (${esc(revSpan)}) · ${esc(fmtInt(meta.source_rows?.neighbourhoods))} wilayah</p>
  `;

  if (dom.footerAttr) {
    dom.footerAttr.textContent = `Snapshot Sep 2026 (${fmtInt(meta.source_rows?.listings)} listing · ${fmtInt(meta.source_rows?.neighbourhoods)} wilayah · ${meta.currency_label}) · ${meta.attribution}.`;
  }
  dom.footerSource.textContent = 'Data diagregasi pada level kubus tanpa mengekspor nama, ID host/reviewer, teks ulasan, URL, koordinat individu, maupun nomor lisensi asli.';

  const allNotes = [...(meta.notes || []), ...(meta.cleaning_summary || [])].map(localizeMetaNote);
  dom.footerNotes.innerHTML = allNotes.map((n) => `<li>${esc(n)}</li>`).join('');
}

function renderInsightHeadline(now, st, meta, nbAgg) {
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const targets = meta.targets || {};
  const scopeLabel =
    st.neighbourhood !== 'ALL'
      ? st.neighbourhood
      : st.roomType !== 'ALL' || st.hostSegment !== 'ALL'
        ? 'filter aktif'
        : 'seluruh Toronto';

  if (now.n === 0) {
    dom.insight.innerHTML = `Tidak ada listing pada <b>${esc(scopeLabel)}</b>. Ubah atau reset filter untuk melihat indikator.`;
    dom.targetsDrawer.innerHTML = '';
    return;
  }
  if (isHidden(now.n, minN)) {
    dom.insight.innerHTML = `Agregat <b>${esc(scopeLabel)}</b> disembunyikan karena jumlah listing kurang dari ${minN} sesuai aturan privasi.`;
    dom.targetsDrawer.innerHTML = '';
    return;
  }

  const tK1 = targets.k1_commercial_share?.value;
  const tK5 = targets.k5_avg_availability?.value;
  const tK6 = targets.k6_no_license_share?.value;
  const tK2 = targets.k2_est_occupancy;
  const tK3 = targets.k3_est_revenue_mean;
  const tK4 = targets.k4_median_price;

  const missCodes = [];
  if (tK1 != null && now.k1 > tK1) missCodes.push('K1');
  if (tK5 != null && now.k5 > tK5) missCodes.push('K5');
  if (tK6 != null && now.k6 > tK6) missCodes.push('K6');

  // Hitung 3 wilayah prioritas teratas berdasarkan K1 (volume >= minN) serta hotspot volume tinggi
  const validNb = [...nbAgg.entries()]
    .filter(([, t]) => t.n_listing >= minN)
    .map(([name, t]) => ({
      name,
      k1: t.n_komersial / t.n_listing,
      k6: t.n_tanpa_lisensi / t.n_listing,
      n: t.n_listing,
      nKom: t.n_komersial,
    }));
  const topKom = validNb.slice().sort((a, b) => b.k1 - a.k1).slice(0, 3);
  const topHighVol = validNb
    .filter((d) => d.n >= 300 && d.name !== topKom[0]?.name)
    .sort((a, b) => b.k1 - a.k1)[0];
  const topNames = topKom.map((d) => `${esc(d.name)} (${esc(fmtPct(d.k1))}, n ${esc(fmtInt(d.n))})`).join(', ');

  if (missCodes.length === 0) {
    dom.insight.innerHTML = `Dari 6 KPI di <b>${esc(scopeLabel)}</b>, seluruh 3 target pengawasan (K1, K5, dan K6) sudah memenuhi batas acuan, sementara K2, K3, dan K4 dipantau pada rentang tipikal ekonomi.`;
  } else {
    const codeStr =
      missCodes.length === 1
        ? missCodes[0]
        : missCodes.length === 2
          ? `${missCodes[0]} dan ${missCodes[1]}`
          : `${missCodes[0]}, ${missCodes[1]}, dan ${missCodes[2]}`;
    const volClause = topHighVol
      ? ` serta konsentrasi bervolume tinggi di <b>${esc(topHighVol.name)} (${esc(fmtPct(topHighVol.k1))}, n ${esc(fmtInt(topHighVol.n))})</b>`
      : '';
    const leadNb =
      st.neighbourhood === 'ALL' && topKom.length
        ? `, dengan proporsi komersial tertinggi di <b>${esc(topKom[0].name)} (${esc(fmtPct(topKom[0].k1))}, n ${esc(fmtInt(topKom[0].n))})</b>${volClause}`
        : '';
    dom.insight.innerHTML = `<span class="insight-accent">Dari 6 KPI, ${missCodes.length} dari 3 target pengawasan (${codeStr}) belum tercapai</span> di ${esc(scopeLabel)}${leadNb}. Sementara K2, K3, dan K4 dipantau pada rentang tipikal ekonomi.`;
  }

  dom.targetsDrawer.innerHTML = `
    <div class="targets-grid">
      <div>
        <h3>3 Target Pengawasan (Batas Maksimum M3)</h3>
        <dl class="targets-list">
          <div><dt>T1 · K1 Komersial</dt><dd>Aktual <b>${esc(fmtPct(now.k1))}</b> vs target <b>maks. ${esc(fmtPct(tK1))}</b> (median 140 wilayah). Menekan konsentrasi rumah utuh yang dikelola operator multi-listing.</dd></div>
          <div><dt>T2 · K6 Tanpa Lisensi</dt><dd>Aktual <b>${esc(fmtPct(now.k6))}</b> vs target <b>maks. ${esc(fmtPct(tK6))}</b> (kuartil terbaik P25). Meningkatkan kelengkapan pencantuman nomor registrasi STR.</dd></div>
          <div><dt>T3 · K5 Ketersediaan</dt><dd>Aktual <b>${esc(fmtDec1(now.k5))} hr</b> vs target <b>maks. ${esc(fmtDec1(tK5))} hr/thn</b> (P25, mendekati ambang 180 hari) agar pasokan hunian tetap seimbang.</dd></div>
        </dl>
      </div>
      <div>
        <h3>3 Indikator Pantauan Ekonomi &amp; Rekomendasi</h3>
        <dl class="targets-list">
          <div><dt>K2, K3, K4 (Acuan P50 hingga P75)</dt><dd>Okupansi estimasi dipantau di <b>${esc(fmtPct(tK2?.low))} sampai ${esc(fmtPct(tK2?.high))}</b>, rata-rata pendapatan estimasi <b>${esc(fmtDec1((tK3?.low || 0) / 1000))} rb sampai ${esc(fmtDec1((tK3?.high || 0) / 1000))} rb CAD</b>, dan median harga <b>${esc(fmtDec1(tK4?.low))} sampai ${esc(fmtDec1(tK4?.high))} CAD/malam</b>.</dd></div>
          <div><dt>Prioritas Tindak Lanjut</dt><dd>${
            topNames
              ? `Fokuskan kajian kebijakan komersialisasi dan sosialisasi registrasi pada wilayah dengan proporsi K1 tertinggi pada filter ini: <b>${topNames}</b>.`
              : 'Gunakan filter wilayah untuk melihat prioritas pengawasan lokal.'
          }</dd></div>
        </dl>
      </div>
    </div>
  `;
}

function buildFilterControls(data) {
  const rooms = ROOM_ORDER.filter((rt) => data.cube.some((r) => r.room_type === rt));
  dom.selRoom.innerHTML =
    `<option value="ALL">Semua tipe</option>` +
    rooms.map((rt) => `<option value="${esc(rt)}">${esc(rt)}</option>`).join('');

  dom.selHost.innerHTML =
    `<option value="ALL">Semua segmen</option>` +
    HOST_ORDER.map((hs) => `<option value="${esc(hs)}">${esc(HOST_LABEL[hs])}</option>`).join('');

  dom.selRoom.addEventListener('change', (e) => setState({ roomType: e.target.value }));
  dom.selHost.addEventListener('change', (e) => setState({ hostSegment: e.target.value }));
  dom.selNb.addEventListener('change', (e) => setState({ neighbourhood: e.target.value }));
  if (dom.clrRoom) dom.clrRoom.addEventListener('click', () => setState({ roomType: 'ALL' }));
  if (dom.clrHost) dom.clrHost.addEventListener('click', () => setState({ hostSegment: 'ALL' }));
  if (dom.clrNb) dom.clrNb.addEventListener('click', () => setState({ neighbourhood: 'ALL' }));
  dom.btnReset.addEventListener('click', resetFilters);

  dom.navTabs.forEach((btn) => {
    const info = TAB_INFO[btn.dataset.tab];
    const openTabTip = () => {
      if (!info) return;
      const b = btn.getBoundingClientRect();
      const horizontalNav = window.innerWidth <= 960;
      showTip(
        tipHtml(info.title, info.rows, info.note),
        horizontalNav
          ? { clientX: b.left + b.width / 2, clientY: b.bottom + 8 }
          : { clientX: b.right + 4, clientY: b.top + b.height / 2 },
      );
    };
    btn.addEventListener('mouseenter', openTabTip);
    btn.addEventListener('focus', openTabTip);
    btn.addEventListener('mouseleave', hideTip);
    btn.addEventListener('blur', hideTip);
    btn.addEventListener('click', () => {
      hideTip();
      setState({ tab: btn.dataset.tab });
    });
  });

  if (dom.btnTargets && dom.targetsDrawer && dom.targetsWrap) {
    dom.btnTargets.addEventListener('click', () => {
      const open = dom.targetsWrap.classList.contains('is-closed');
      dom.targetsWrap.classList.toggle('is-closed', !open);
      dom.targetsDrawer.setAttribute('aria-hidden', String(!open));
      dom.targetsDrawer.inert = !open;
      dom.btnTargets.setAttribute('aria-expanded', String(open));
      dom.btnTargets.textContent = open ? 'Tutup target' : 'Target & rekomendasi';
    });
  }

  if (dom.btnKpiToggle && dom.kpiSection && dom.kpiWrap) {
    const applyKpiCollapsed = (collapsed) => {
      dom.kpiWrap.classList.toggle('is-closed', collapsed);
      dom.kpiSection.setAttribute('aria-hidden', String(collapsed));
      dom.kpiSection.inert = collapsed;
      if (dom.insightWrap) dom.insightWrap.classList.toggle('is-closed', collapsed);
      if (dom.insight) dom.insight.setAttribute('aria-hidden', String(collapsed));
      if (dom.insightBar) dom.insightBar.classList.toggle('is-kpi-collapsed', collapsed);
      dom.btnKpiToggle.setAttribute('aria-expanded', String(!collapsed));
      dom.btnKpiToggle.textContent = collapsed ? 'Tampilkan KPI' : 'Sembunyikan KPI';
    };
    try {
      if (window.localStorage.getItem('bi_kpi_collapsed') === '1') {
        applyKpiCollapsed(true);
      }
    } catch {
      /* abaikan bila storage tidak tersedia */
    }
    dom.btnKpiToggle.addEventListener('click', () => {
      const next = !dom.kpiWrap.classList.contains('is-closed');
      applyKpiCollapsed(next);
      try {
        window.localStorage.setItem('bi_kpi_collapsed', next ? '1' : '0');
      } catch {
        /* abaikan */
      }
    });
  }

  if (dom.btnSidebar && dom.shell && dom.sidebar) {
    let sidebarFallback = null;
    const finishSidebarResize = () => {
      sidebarAnimating = false;
      if (sidebarFallback) {
        clearTimeout(sidebarFallback);
        sidebarFallback = null;
      }
      renderAll(getState(), { quiet: true });
    };
    dom.shell.addEventListener('transitionend', (e) => {
      if (e.target === dom.shell && e.propertyName === 'grid-template-columns' && sidebarAnimating) {
        finishSidebarResize();
      }
    });
    const applySidebar = (collapsed) => {
      sidebarAnimating = true;
      dom.shell.classList.toggle('is-collapsed', collapsed);
      dom.sidebar.setAttribute('aria-hidden', String(collapsed));
      dom.sidebar.inert = collapsed;
      dom.btnSidebar.setAttribute('aria-expanded', String(!collapsed));
      dom.btnSidebar.setAttribute('aria-label', collapsed ? 'Tampilkan navigasi' : 'Sembunyikan navigasi');
      if (sidebarFallback) clearTimeout(sidebarFallback);
      sidebarFallback = setTimeout(finishSidebarResize, 380);
    };
    try {
      if (window.localStorage.getItem('bi_sidebar_collapsed') === '1') {
        dom.shell.classList.add('is-collapsed');
        dom.sidebar.setAttribute('aria-hidden', 'true');
        dom.sidebar.inert = true;
        dom.btnSidebar.setAttribute('aria-expanded', 'false');
        dom.btnSidebar.setAttribute('aria-label', 'Tampilkan navigasi');
      }
    } catch {
      /* abaikan bila storage tidak tersedia */
    }
    dom.btnSidebar.addEventListener('click', () => {
      const next = !dom.shell.classList.contains('is-collapsed');
      applySidebar(next);
      try {
        window.localStorage.setItem('bi_sidebar_collapsed', next ? '1' : '0');
      } catch {
        /* abaikan */
      }
    });
  }
}

let lastActiveTab = null;
let sidebarAnimating = false;
let lastKpiKey = '';
const panelKeys = new Map();

function syncTabs(activeTab) {
  dom.navTabs.forEach((btn) => {
    const on = btn.dataset.tab === activeTab;
    btn.setAttribute('aria-selected', String(on));
  });
  const changed = lastActiveTab !== null && lastActiveTab !== activeTab;
  lastActiveTab = activeTab;
  for (const [id, el] of Object.entries(dom.views)) {
    if (!el) continue;
    const isNow = id === activeTab;
    el.hidden = !isNow;
    el.classList.remove('is-entering');
    if (isNow && changed) {
      void el.offsetWidth;
      el.classList.add('is-entering');
      el.addEventListener('animationend', () => el.classList.remove('is-entering'), { once: true });
    }
  }
}

let lastNbCascadeKey = '';

function syncNeighbourhoodOptions(st, nbNames, nbAgg, minN) {
  const cascadeKey = `${st.roomType}|${st.hostSegment}|${st.neighbourhood}`;
  if (cascadeKey === lastNbCascadeKey) return;
  lastNbCascadeKey = cascadeKey;

  const parentFiltered = st.roomType !== 'ALL' || st.hostSegment !== 'ALL';
  const avail = [];
  const unavail = [];

  for (const name of nbNames) {
    const n = nbAgg.get(name)?.n_listing ?? 0;
    if (n >= minN) avail.push({ name, n });
    else unavail.push({ name, n });
  }

  const allLabel = parentFiltered
    ? `Semua wilayah (${fmtInt(avail.length)} tersedia)`
    : `Semua wilayah (${fmtInt(nbNames.length)})`;

  let html = `<option value="ALL">${esc(allLabel)}</option>`;
  html += avail
    .map(
      (d) =>
        `<option value="${esc(d.name)}">${esc(d.name)}${parentFiltered ? ` (${fmtInt(d.n)})` : ''}</option>`,
    )
    .join('');

  if (unavail.length) {
    const disabledOpts = unavail
      .map((d) => {
        const keepEnabled = st.neighbourhood === d.name;
        const suffix = d.n === 0 ? 'kosong' : `n < ${minN}`;
        return `<option value="${esc(d.name)}"${keepEnabled ? '' : ' disabled'}>${esc(d.name)} (${suffix})</option>`;
      })
      .join('');
    html += `<optgroup label="Tidak tersedia (${unavail.length})">${disabledOpts}</optgroup>`;
  }

  dom.selNb.innerHTML = html;
}

function syncFilters(st, nowN, allN, nbNames, nbAgg, minN) {
  syncNeighbourhoodOptions(st, nbNames, nbAgg, minN);
  dom.selRoom.value = st.roomType;
  dom.selHost.value = st.hostSegment;
  dom.selNb.value = st.neighbourhood;

  dom.selRoom.classList.toggle('is-active', st.roomType !== 'ALL');
  dom.selHost.classList.toggle('is-active', st.hostSegment !== 'ALL');
  dom.selNb.classList.toggle('is-active', st.neighbourhood !== 'ALL');
  if (dom.clrRoom) dom.clrRoom.hidden = st.roomType === 'ALL';
  if (dom.clrHost) dom.clrHost.hidden = st.hostSegment === 'ALL';
  if (dom.clrNb) dom.clrNb.hidden = st.neighbourhood === 'ALL';

  dom.btnReset.disabled = !hasActiveFilters(st);

  const share = allN ? fmtPct(nowN / allN) : '—';
  dom.filterCount.innerHTML = `<b>${esc(fmtInt(nowN))}</b> / ${esc(fmtInt(allN))} <span>(${esc(share)})</span>`;
}

const pendingTabs = new Set();

function ensureTabAndRender(tab) {
  if (!app || hasTabData(app.data, tab) || pendingTabs.has(tab)) return;
  pendingTabs.add(tab);
  loadTabData(tab)
    .then((part) => {
      Object.assign(app.data, part);
      pendingTabs.delete(tab);
      renderAll(getState());
    })
    .catch((err) => {
      pendingTabs.delete(tab);
      console.error(`[Dashboard BI Toronto] Galat memuat tab ${tab}:`, err);
      showError(err);
    });
}

function renderAll(st, { quiet = false } = {}) {
  if (!app) return;
  const { data, allKpi, nbNames, panels } = app;
  const binW = data.meta.parameters.PRICE_BIN_WIDTH;
  const minN = data.meta.parameters.PRIVACY_MIN_CELL_N;

  syncTabs(st.tab);

  const cubeFiltered = filterCube(data.cube, st);
  const nowKpi = kpiValues(totals(cubeFiltered), binW);
  const nbAgg = groupTotals(filterCube(data.cube, st, ['neighbourhood']), (r) => r.neighbourhood);
  syncFilters(st, nowKpi.n, allKpi.n, nbNames, nbAgg, minN);

  // KPI & narasi eksekutif persisten lintas tab: hanya diperbarui bila filter kubus benar-benar berubah
  const kpiKey = `${st.roomType}|${st.hostSegment}|${st.neighbourhood}`;
  if (kpiKey !== lastKpiKey) {
    const firstPaint = lastKpiKey === '';
    lastKpiKey = kpiKey;
    renderInsightHeadline(nowKpi, st, data.meta, nbAgg);
    renderKpi(dom.kpi, {
      now: nowKpi,
      all: allKpi,
      filtered: hasCubeFilters(st),
      meta: data.meta,
      animateEnter: firstPaint,
    });
  }

  const widthBucket = Math.round((dom.workspace ? dom.workspace.clientWidth : window.innerWidth) / 4);
  const renderIfChanged = (key, sig, fn) => {
    if (panelKeys.get(key) === sig) return;
    panelKeys.set(key, sig);
    fn();
  };

  setAnimSuppressed(quiet);
  try {
    if (st.tab === 'ringkasan') {
      const mapSig = `${st.roomType}|${st.hostSegment}|${st.neighbourhood}|${st.metric}|${widthBucket}`;
      renderIfChanged('v2', mapSig, () => panels.v2.render({ st, nbAgg }));
      renderIfChanged('v3', mapSig, () => panels.v3.render({ st, nbAgg, allKpi }));
      if (hasTabData(data, 'ringkasan')) {
        const v1Sig = `${st.roomType}|${st.hostSegment}|${st.yearFrom}|${st.yearTo}|${st.neighbourhood !== 'ALL' ? 1 : 0}|${widthBucket}`;
        renderIfChanged('v1', v1Sig, () => panels.v1.render({ st, monthly: data.monthly }));
      } else {
        ensureTabAndRender('ringkasan');
      }
    } else if (st.tab === 'komersial') {
      const hostRows = filterCube(data.cube, st, ['hostSegment']);
      const v4Sig = `${st.roomType}|${st.neighbourhood}|${st.hostSegment}|${widthBucket}`;
      renderIfChanged('v4', v4Sig, () => panels.v4.render({ st, rows: hostRows }));
      if (hasTabData(data, 'komersial')) {
        const v10Sig = `${st.roomType}|${st.hostSegment !== 'ALL' ? 1 : 0}|${st.neighbourhood !== 'ALL' ? 1 : 0}|${widthBucket}`;
        renderIfChanged('v10', v10Sig, () => panels.v10.render({ st, priceOcc: data.priceOcc }));
      } else {
        ensureTabAndRender('komersial');
      }
    } else if (st.tab === 'ekonomi') {
      const v5Sig = `${st.roomType}|${st.hostSegment}|${st.neighbourhood}|${widthBucket}`;
      renderIfChanged('v5', v5Sig, () => panels.v5.render({ st, rows: cubeFiltered }));
      if (hasTabData(data, 'ekonomi')) {
        const v6Sig = `${st.roomType}|${st.hostSegment}|${st.neighbourhood !== 'ALL' ? 1 : 0}|${widthBucket}`;
        renderIfChanged('v6', v6Sig, () => panels.v6.render({ st, availability: data.availability }));
      } else {
        ensureTabAndRender('ekonomi');
      }
    } else if (st.tab === 'lisensi') {
      if (hasTabData(data, 'lisensi')) {
        const licSig = `${st.roomType}|${st.hostSegment}|${st.neighbourhood !== 'ALL' ? 1 : 0}|${widthBucket}`;
        renderIfChanged('v7', licSig, () => panels.v7.render({ st, license: data.license }));
        renderIfChanged('v8', licSig, () => panels.v8.render({ st, property: data.property }));
      } else {
        ensureTabAndRender('lisensi');
      }
      renderIfChanged('quality', 'static-sep-2026', () => panels.quality.render({ cube: data.cube, geo: data.geo }));
    }
  } finally {
    setAnimSuppressed(false);
  }
}

let eventsBound = false;

async function boot() {
  dom.error.hidden = true;
  showSkeletons();

  try {
    const data = await loadInitial();
    const binW = data.meta.parameters.PRICE_BIN_WIDTH;
    const allKpi = kpiValues(totals(data.cube), binW);
    const nbNames = [...new Set(data.cube.map((r) => r.neighbourhood))].sort((a, b) => a.localeCompare(b, 'id'));
    const nbSet = new Set(nbNames);
    const roomSet = new Set(ROOM_ORDER);
    const hostSet = new Set(HOST_ORDER);

    const minRevYear = data.meta.reviews_period ? Number(data.meta.reviews_period.from.slice(0, 4)) : 2010;
    const maxRevYear = data.meta.reviews_period ? Number(data.meta.reviews_period.to.slice(0, 4)) : 2026;

    initState((s) => {
      const validY = (y) => y != null && y >= minRevYear && y <= maxRevYear;
      const yf = validY(s.yearFrom) ? s.yearFrom : null;
      const yt = validY(s.yearTo) ? s.yearTo : null;
      return {
        roomType: roomSet.has(s.roomType) ? s.roomType : 'ALL',
        hostSegment: hostSet.has(s.hostSegment) ? s.hostSegment : 'ALL',
        neighbourhood: nbSet.has(s.neighbourhood) ? s.neighbourhood : 'ALL',
        yearFrom: yf && yt && yf > yt ? yt : yf,
        yearTo: yf && yt && yt < yf ? yf : yt,
        metric: METRIC_ORDER.includes(s.metric) ? s.metric : 'k1',
        tab: TAB_ORDER.includes(s.tab) ? s.tab : 'ringkasan',
      };
    });

    const initialTab = getState().tab;
    if (!hasTabData(data, initialTab)) {
      Object.assign(data, await loadTabData(initialTab));
    }

    renderChrome(data.meta);
    buildFilterControls(data);

    const metrics = makeMetrics(data.meta.parameters, data.meta.currency_label);
    const actions = {
      setMetric: (metric) => setState({ metric }),
      setYearRange: (yearFrom, yearTo) => setState({ yearFrom, yearTo }),
      pickNeighbourhood: toggleNeighbourhood,
      pickHostSegment: toggleHostSegment,
      reset: resetFilters,
    };

    const panels = {
      v1: createReviewsPanel(dom.panels.v1, { meta: data.meta, actions }),
      v2: createMapPanel(dom.panels.v2, { metrics, meta: data.meta, nbNames, geo: data.geo, actions }),
      v3: createRankPanel(dom.panels.v3, { metrics, meta: data.meta, nbNames, actions }),
      v4: createHostPanel(dom.panels.v4, { meta: data.meta, actions }),
      v5: createPricePanel(dom.panels.v5, { meta: data.meta, actions }),
      v6: createAvailabilityPanel(dom.panels.v6, { meta: data.meta, actions }),
      v7: createLicensePanel(dom.panels.v7, { meta: data.meta, actions }),
      v8: createCompositionPanel(dom.panels.v8, { meta: data.meta, actions }),
      v10: createPriceOccPanel(dom.panels.v10, { meta: data.meta, actions }),
      quality: createDataQualityPanel(dom.panels.quality, { meta: data.meta }),
    };

    app = { data, allKpi, nbNames, panels };

    if (!eventsBound) {
      eventsBound = true;
      subscribe(renderAll);
      let resizeTimer = null;
      let lastW = dom.workspace ? dom.workspace.clientWidth : window.innerWidth;
      const scheduleRender = () => {
        if (sidebarAnimating) return;
        const curW = dom.workspace ? dom.workspace.clientWidth : window.innerWidth;
        if (Math.abs(curW - lastW) <= 3) return;
        lastW = curW;
        if (resizeTimer) clearTimeout(resizeTimer);
        resizeTimer = setTimeout(() => renderAll(getState(), { quiet: true }), 150);
      };
      if (typeof ResizeObserver !== 'undefined' && dom.workspace) {
        new ResizeObserver(scheduleRender).observe(dom.workspace);
      } else {
        window.addEventListener('resize', scheduleRender);
      }
    }

    renderAll(getState());
  } catch (err) {
    console.error('[Dashboard BI Toronto] Galat pemuatan data:', err);
    showError(err);
  }
}

boot();
