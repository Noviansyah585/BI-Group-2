import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { animMs, fmtInt, fmtPct } from '../utils/format.js';
import { inkOn } from '../utils/palette.js';

const PRICE_BINS = [0, 50, 100, 150, 200, 250, 300, 350, 400, 450, 500, 550]; // 550 = 550+
const OCC_BINS = [0, 10, 20, 30, 40, 50, 60, 70];
const HEAT_RAMP = ['#f1f5f9', '#bae6fd', '#60a5fa', '#1e5f8a', '#0f2f4a'];

function priceLabel(b) {
  return b >= 550 ? '550+' : `${b}–${b + 49}`;
}

function priceTick(b) {
  return b >= 550 ? '550+' : String(b);
}

function occLabel(b) {
  return b >= 70 ? '70% (batas)' : `${b}–${b + 9}%`;
}

/**
 * V10: Heatmap hubungan harga tayang (CAD/malam) x estimasi tingkat okupansi (%).
 * Memenuhi jenis visual "hubungan" (relationship) tanpa memplot ribuan titik individual.
 */
export function createPriceOccPanel(root, { meta, actions }) {
  const cur = meta.currency_label;
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const panel = createPanel(root, {
    id: 'v10',
    title: 'Hubungan harga per malam dan estimasi okupansi',
    unit: `jumlah listing per sel harga (${cur}/mlm) x estimasi okupansi (%)`,
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType'],
    ignores: ['hostSegment', 'neighbourhood'],
    extra: 'Setiap sel mengelompokkan listing dalam rentang harga 50 CAD dan pita okupansi estimasi 10 poin.',
  });

  function render({ st, priceOcc }) {
    if (!priceOcc) return;
    panel.syncScope(st);

    const filtered = priceOcc.filter((r) => st.roomType === 'ALL' || r.room_type === st.roomType);
    const cellMap = new Map();
    let total = 0;
    let under200 = 0;
    let over550 = 0;

    for (const r of filtered) {
      const pb = r.price_bin >= 550 ? 550 : r.price_bin;
      const ob = Math.min(70, Math.max(0, r.occ_bin));
      const key = `${pb}|${ob}`;
      cellMap.set(key, (cellMap.get(key) || 0) + r.count);
      total += r.count;
      if (r.price_bin < 200) under200 += r.count;
      if (r.price_bin >= 550) over550 += r.count;
    }

    const subtitle = `Hubungan harga tayang (${cur}/mlm) & estimasi okupansi (Sep 2026)`;
    panel.setSubtitle(subtitle);

    if (total === 0) {
      panel.setTitle('Tidak ada pasangan harga dan okupansi pada filter aktif');
      panel.message('Tidak ada listing berharga valid pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Hubungan harga dan estimasi okupansi', columns: [], rows: [] });
      return;
    }

    const cells = [];
    let peak = { pb: 50, ob: 0, count: 0 };
    for (const ob of OCC_BINS) {
      for (const pb of PRICE_BINS) {
        const count = cellMap.get(`${pb}|${ob}`) || 0;
        const hidden = count > 0 && count < minN;
        const c = { pb, ob, count, hidden };
        cells.push(c);
        if (count > peak.count) peak = c;
      }
    }

    const scopeTxt = st.roomType !== 'ALL' ? `Pada ${st.roomType}, puncak` : 'Kepadatan tertinggi';
    panel.setTitle(
      `${scopeTxt} berada di harga ${priceLabel(peak.pb)} ${cur} & okupansi ${occLabel(peak.ob)} (${fmtInt(peak.count)} listing)`,
    );

    const body = panel.body;
    body.innerHTML = '';

    const sub = document.createElement('p');
    sub.className = 'panel-subnote';
    sub.textContent = `${fmtPct(under200 / total)} listing berharga di bawah 200 ${cur}/malam. Warna makin gelap menandakan jumlah listing makin banyak (Estimasi).`;
    body.appendChild(sub);

    const width = Math.max(320, body.clientWidth || 600);
    const margin = { top: 10, right: 16, bottom: 44, left: 72 };
    const cellH = 28;
    const ih = OCC_BINS.length * cellH;
    const iw = Math.max(200, width - margin.left - margin.right);
    const height = ih + margin.top + margin.bottom;

    const x = d3.scaleBand().domain(PRICE_BINS).range([0, iw]).padding(0.06);
    const y = d3.scaleBand().domain(OCC_BINS).range([ih, 0]).padding(0.08);
    const maxCount = d3.max(cells, (d) => (d.hidden ? 0 : d.count)) || 1;
    const color = d3
      .scaleSqrt()
      .domain([0, maxCount * 0.15, maxCount * 0.4, maxCount * 0.72, maxCount])
      .range(HEAT_RAMP)
      .clamp(true);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'img')
      .attr('aria-label', `Heatmap hubungan harga per malam dalam ${cur} dan estimasi okupansi`);

    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);

    const rects = g
      .selectAll('rect.hm-cell')
      .data(cells)
      .join('rect')
      .attr('class', 'hm-cell hit')
      .attr('tabindex', (d) => (d.count > 0 ? 0 : -1))
      .attr('role', 'graphics-symbol')
      .attr('aria-label', (d) =>
        d.hidden
          ? `Harga ${priceLabel(d.pb)} ${cur}, okupansi ${occLabel(d.ob)}: kurang dari ${minN} listing, disembunyikan`
          : `Harga ${priceLabel(d.pb)} ${cur}, okupansi ${occLabel(d.ob)}: ${fmtInt(d.count)} listing`,
      )
      .attr('x', (d) => x(d.pb))
      .attr('y', (d) => y(d.ob))
      .attr('width', x.bandwidth())
      .attr('height', y.bandwidth())
      .attr('rx', 2)
      .attr('fill', '#f8fafc')
      .attr('stroke', '#ffffff')
      .attr('stroke-width', 1);

    const dur = animMs(300);
    rects
      .transition()
      .duration(dur)
      .ease(d3.easeCubicOut)
      .attr('fill', (d) => {
        if (d.count === 0) return '#f8fafc';
        if (d.hidden) return '#eef2f6';
        return color(d.count);
      });

    // Label angka langsung pada sel padat agar terbaca cepat tanpa hover
    const showText = x.bandwidth() >= 30;
    if (showText) {
      g.selectAll('text.hm-val')
        .data(cells.filter((d) => !d.hidden && d.count >= Math.max(10, maxCount * 0.08)))
        .join('text')
        .attr('class', 'hm-val')
        .attr('x', (d) => x(d.pb) + x.bandwidth() / 2)
        .attr('y', (d) => y(d.ob) + y.bandwidth() / 2 + 3.5)
        .attr('text-anchor', 'middle')
        .attr('pointer-events', 'none')
        .attr('font-size', '10px')
        .attr('font-weight', '600')
        .attr('fill', (d) => inkOn(color(d.count)))
        .text((d) => fmtInt(d.count));
    }

    const tipFor = (d) =>
      d.hidden
        ? tipHtml(`${priceLabel(d.pb)} ${cur} · Okupansi ${occLabel(d.ob)}`, [
            ['Jumlah listing', `n < ${minN}, disembunyikan`],
          ])
        : tipHtml(
            `${priceLabel(d.pb)} ${cur} · Okupansi ${occLabel(d.ob)}`,
            [
              ['Jumlah listing', fmtInt(d.count)],
              ['Porsi dalam grafik', fmtPct(d.count / total)],
            ],
            'Okupansi adalah Estimasi (model Inside Airbnb, batas atas 70%).',
          );

    rects
      .on('pointerenter', (evt, d) => {
        if (d.count === 0) return;
        d3.select(evt.currentTarget).attr('stroke', '#111827').attr('stroke-width', 1.6);
        showTip(tipFor(d), evt);
      })
      .on('pointermove', moveTip)
      .on('pointerleave', (evt) => {
        d3.select(evt.currentTarget).attr('stroke', '#ffffff').attr('stroke-width', 1);
        hideTip();
      })
      .on('focus', (evt, d) => {
        if (d.count === 0) return;
        d3.select(evt.currentTarget).attr('stroke', '#111827').attr('stroke-width', 1.6);
        showTip(tipFor(d), anchorAt(svg.node(), margin.left + x(d.pb) + x.bandwidth() / 2, margin.top + y(d.ob) + y.bandwidth() / 2));
      })
      .on('blur', (evt) => {
        d3.select(evt.currentTarget).attr('stroke', '#ffffff').attr('stroke-width', 1);
        hideTip();
      });

    // Sumbu X (Harga CAD) & Sumbu Y (Estimasi Okupansi %)
    g.append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(0,${ih})`)
      .call(d3.axisBottom(x).tickSizeOuter(0).tickFormat(priceTick));

    g.append('text')
      .attr('class', 'axis-label')
      .attr('x', iw / 2)
      .attr('y', ih + 34)
      .attr('text-anchor', 'middle')
      .text(`Harga tayang per malam (${cur}, bin 50 ${cur})`);

    g.append('g')
      .attr('class', 'axis')
      .call(d3.axisLeft(y).tickSizeOuter(0).tickFormat((b) => (b === 70 ? '70% maks.' : `${b}–${b + 9}%`)));

    // Legenda ringkas di bawah grafik
    const leg = document.createElement('div');
    leg.className = 'keyrow keyrow-split';
    leg.innerHTML = `
      <span class="keyrow-items">
        <span class="key-item"><i class="key-swatch" style="background:${HEAT_RAMP[0]}"></i>Sedikit</span>
        <span class="key-item"><i class="key-swatch" style="background:${HEAT_RAMP[2]}"></i>Menengah</span>
        <span class="key-item"><i class="key-swatch" style="background:${HEAT_RAMP[4]}"></i>Padat (${fmtInt(maxCount)})</span>
      </span>
      <span class="panel-hint">Total ${fmtInt(total)} listing berharga valid</span>
    `;
    body.appendChild(leg);

    panel.setNote(
      `Heatmap agregat (bukan titik individual) menunjukkan konsentrasi pasar pada irisan harga dan Estimasi okupansi. Kolom 550+ merangkum ${fmtInt(over550)} listing di rentang 550–${fmtInt(meta.parameters.PRICE_CAP)} ${cur}. Sel dengan kurang dari ${minN} listing disembunyikan.`,
    );

    const tableRows = cells
      .filter((d) => d.count > 0)
      .sort((a, b) => b.count - a.count)
      .map((d) => ({
        price: `${priceLabel(d.pb)} ${cur}`,
        occ: occLabel(d.ob),
        n: d.hidden ? `n < ${minN}` : fmtInt(d.count),
        share: d.hidden ? 'disembunyikan' : fmtPct(d.count / total),
      }));

    panel.setTable({
      caption: `Sebaran listing pada irisan harga (${cur}) dan estimasi okupansi`,
      columns: [
        { key: 'price', label: `Rentang harga (${cur})` },
        { key: 'occ', label: 'Estimasi okupansi' },
        { key: 'n', label: 'Listing', numeric: true },
        { key: 'share', label: 'Porsi', numeric: true },
      ],
      rows: tableRows,
    });
  }

  return { render };
}
