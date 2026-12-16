import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { groupTotals, isHidden, quantileFromBins } from '../data/aggregate.js';
import { animMs, fmtDec1, fmtInt, fmtPct } from '../utils/format.js';
import { INK, ROOM_COLOR, ROOM_ORDER, ROOM_TEXT, tint } from '../utils/palette.js';

/**
 * V5: distribusi harga tayang per tipe kamar (histogram per bin 20, terpotong di PRICE_CAP),
 * diturunkan langsung dari price_bins pada cube_listings.json agar mengikuti filter wilayah,
 * tipe kamar, dan segmen host secara konsisten dengan K4.
 */
export function createPricePanel(root, { meta, actions }) {
  const cur = meta.currency_label;
  const cap = meta.parameters.PRICE_CAP;
  const binW = meta.parameters.PRICE_BIN_WIDTH;
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const maxBin = Math.floor(cap / binW) * binW;
  const displayMax = Math.min(maxBin + binW, 1000); // sumbu tampilan rapi sampai 1.000; ekor >1.000 diringkas di catatan

  const panel = createPanel(root, {
    id: 'v5',
    title: `Distribusi harga per malam per tipe kamar (${cur}, Sep 2026)`,
    unit: `${cur} per malam (harga tayang; lebar bin ${binW}, dipotong di batas atas ${fmtDec1(cap)})`,
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment', 'neighbourhood'],
    ignores: [],
  });

  function render({ st, rows }) {
    const byRoom = groupTotals(rows, (r) => r.room_type);
    const activeRooms = ROOM_ORDER.filter((rt) => st.roomType === 'ALL' || rt === st.roomType)
      .map((rt) => {
        const t = byRoom.get(rt);
        const n = t ? t.n_price : 0;
        if (!t || n === 0) return null;
        return {
          rt,
          n,
          hidden: isHidden(n, minN),
          bins: t.bins,
          p25: quantileFromBins(t.bins, binW, 0.25),
          med: quantileFromBins(t.bins, binW, 0.5),
          p75: quantileFromBins(t.bins, binW, 0.75),
        };
      })
      .filter(Boolean);

    panel.setSubtitle(`Distribusi harga tayang per malam per tipe kamar (${cur}, Sep 2026)`);
    if (!activeRooms.length) {
      panel.setTitle(`Distribusi harga per malam (${cur}, Sep 2026)`);
      panel.message('Tidak ada listing dengan harga valid pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Distribusi harga', columns: [], rows: [] });
      return;
    }

    const visibleRooms = activeRooms.filter((r) => !r.hidden && r.med != null);
    if (visibleRooms.length >= 2) {
      const sorted = visibleRooms.slice().sort((a, b) => b.med - a.med);
      const hi = sorted[0];
      const lo = sorted[sorted.length - 1];
      panel.setTitle(
        `Median harga tertinggi pada ${hi.rt} (${fmtDec1(hi.med)} ${cur}) dan terendah ${lo.rt} (${fmtDec1(lo.med)} ${cur})`,
      );
    } else if (visibleRooms.length === 1) {
      const r = visibleRooms[0];
      panel.setTitle(
        `Median harga ${r.rt} sebesar ${fmtDec1(r.med)} ${cur}/mlm dengan rentang tengah ${fmtInt(r.p25)}–${fmtInt(r.p75)} ${cur}`,
      );
    } else {
      panel.setTitle(`Distribusi harga per malam per tipe kamar (${cur}, Sep 2026)`);
    }

    const body = panel.body;
    body.innerHTML = '';

    // Hitung total ekor > displayMax terlebih dahulu agar catatan tampil ringkas di atas grafik
    let tailCount = 0;
    let totalPriced = 0;
    for (const item of activeRooms) {
      totalPriced += item.n;
      for (const [b, cnt] of item.bins.entries()) {
        if (b >= displayMax) tailCount += cnt;
      }
    }

    const legRow = document.createElement('div');
    legRow.className = 'keyrow';
    legRow.innerHTML = `
      <span class="key-item"><i class="key-dash" aria-hidden="true"></i>Median</span>
      <span class="key-item"><i class="key-swatch key-iqr" aria-hidden="true"></i>Rentang tengah (IQR P25–P75)</span>
    `;
    body.appendChild(legRow);

    const width = Math.max(300, body.clientWidth || 540);
    const margin = { top: 24, right: 34, bottom: 26, left: 10 };
    const facetH = 92;
    const gapY = 14;
    const topAxisH = 22;
    const totalH = topAxisH + activeRooms.length * facetH + (activeRooms.length - 1) * gapY + 26;
    const iw = width - margin.left - margin.right;

    const binsDomain = d3.range(0, displayMax, binW);
    const x = d3.scaleLinear().domain([0, displayMax]).range([0, iw]);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${totalH}`)
      .attr('width', width)
      .attr('height', totalH)
      .attr('role', 'img')
      .attr('aria-label', `Histogram distribusi harga per malam menurut tipe kamar dalam ${cur}`);

    const fmtPriceTick = (v) => (v === displayMax ? `${fmtInt(v)}${tailCount > 0 ? '+' : ''} ${cur}` : fmtInt(v));

    // Sumbu X atas ringkas agar skala CAD langsung terbaca tanpa menggulir ke bawah
    svg
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${margin.left},${topAxisH - 4})`)
      .call(d3.axisTop(x).ticks(6).tickSizeOuter(0).tickFormat(fmtPriceTick));

    activeRooms.forEach((item, idx) => {
      const yOffset = topAxisH + idx * (facetH + gapY);
      const fg = svg.append('g').attr('transform', `translate(${margin.left},${yOffset})`);
      const col = ROOM_COLOR[item.rt];
      const textCol = ROOM_TEXT[item.rt];

      // Header kecil per tipe kamar (pelabelan langsung)
      fg.append('text')
        .attr('class', 'lbl lbl-strong')
        .attr('x', 0)
        .attr('y', 14)
        .attr('fill', textCol)
        .text(item.rt);

      if (item.hidden) {
        fg.append('text')
          .attr('class', 'lbl-2')
          .attr('x', 0)
          .attr('y', 44)
          .text(`n < ${minN}, disembunyikan (agregat di bawah batas privasi)`);
        fg.append('line')
          .attr('x1', 0)
          .attr('x2', iw)
          .attr('y1', facetH - 8)
          .attr('y2', facetH - 8)
          .attr('stroke', '#e4dfd4');
        return;
      }

      fg.append('text')
        .attr('class', 'lbl-2')
        .attr('x', iw)
        .attr('y', 14)
        .attr('text-anchor', 'end')
        .text(`Median ${fmtDec1(item.med)} ${cur} · IQR ${fmtInt(item.p25)}–${fmtInt(item.p75)} ${cur} · n ${fmtInt(item.n)}`);

      const plotTop = 22;
      const plotH = facetH - plotTop - 8;

      const barData = binsDomain.map((b) => {
        const cnt = item.bins.get(b) || 0;
        return { b, cnt, pct: cnt / item.n };
      });

      const maxPct = d3.max(barData, (d) => d.pct) || 0.2;
      const y = d3.scaleLinear().domain([0, maxPct]).range([plotTop + plotH, plotTop]);

      // Pita IQR tipis di latar
      if (item.p25 != null && item.p75 != null) {
        const x1 = x(Math.min(displayMax, item.p25));
        const x2 = x(Math.min(displayMax, item.p75));
        fg.append('rect')
          .attr('x', x1)
          .attr('y', plotTop)
          .attr('width', Math.max(1, x2 - x1))
          .attr('height', plotH)
          .attr('fill', tint(col, 0.88));
      }

      // Garis dasar
      fg.append('line')
        .attr('x1', 0)
        .attr('x2', iw)
        .attr('y1', plotTop + plotH)
        .attr('y2', plotTop + plotH)
        .attr('stroke', '#c9c2b2');

      const bwPx = Math.max(1.5, x(binW) - x(0) - 1);
      const dur = animMs(280);
      const bars = fg
        .selectAll('rect.bar')
        .data(barData.filter((d) => d.cnt > 0))
        .join('rect')
        .attr('class', 'bar hit')
        .attr('tabindex', 0)
        .attr('role', 'graphics-symbol')
        .attr(
          'aria-label',
          (d) => `${item.rt}, harga ${d.b}–${d.b + binW} ${cur}: ${fmtInt(d.cnt)} listing (${fmtPct(d.pct)})`,
        )
        .attr('x', (d) => x(d.b) + 0.5)
        .attr('y', dur > 0 ? plotTop + plotH : (d) => y(d.pct))
        .attr('width', bwPx)
        .attr('height', dur > 0 ? 0 : (d) => Math.max(1, plotTop + plotH - y(d.pct)))
        .attr('fill', col)
        .attr('fill-opacity', 0.82)
        .on('pointerenter', (evt, d) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 1);
          showTip(
            tipHtml(`${item.rt} · ${d.b}–${d.b + binW} ${cur}`, [
              ['Jumlah listing', fmtInt(d.cnt)],
              ['Porsi di tipe kamar', fmtPct(d.pct)],
              ['Median tipe kamar', `${fmtDec1(item.med)} ${cur}`],
            ]),
            evt,
          );
        })
        .on('pointermove', moveTip)
        .on('pointerleave', (evt) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 0.82);
          hideTip();
        })
        .on('focus', (evt, d) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 1);
          showTip(
            tipHtml(`${item.rt} · ${d.b}–${d.b + binW} ${cur}`, [
              ['Jumlah listing', fmtInt(d.cnt)],
              ['Porsi di tipe kamar', fmtPct(d.pct)],
              ['Median tipe kamar', `${fmtDec1(item.med)} ${cur}`],
            ]),
            anchorAt(svg.node(), margin.left + x(d.b), yOffset + y(d.pct)),
          );
        })
        .on('blur', (evt) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 0.82);
          hideTip();
        });

      if (dur > 0) {
        bars
          .transition()
          .duration(dur)
          .ease(d3.easeCubicOut)
          .attr('y', (d) => y(d.pct))
          .attr('height', (d) => Math.max(1, plotTop + plotH - y(d.pct)));
      }

      // Penanda garis median
      if (item.med != null && item.med <= displayMax) {
        const mx = x(item.med);
        fg.append('line')
          .attr('x1', mx)
          .attr('x2', mx)
          .attr('y1', plotTop - 2)
          .attr('y2', plotTop + plotH)
          .attr('stroke', INK)
          .attr('stroke-width', 1.6)
          .attr('stroke-dasharray', '3 2')
          .attr('pointer-events', 'none');
      }
    });

    // Sumbu X bersama di bagian bawah
    svg
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${margin.left},${totalH - 22})`)
      .call(d3.axisBottom(x).ticks(6).tickSizeOuter(0).tickFormat(fmtPriceTick));

    const tailNote =
      tailCount > 0
        ? ` Sumbu ditampilkan sampai ${fmtInt(displayMax)} ${cur} agar badan distribusi terbaca jelas; terdapat ${fmtInt(tailCount)} listing di rentang ${fmtInt(displayMax)}–${fmtDec1(cap)} ${cur}.`
        : '';
    panel.setNote(
      `Mencakup ${fmtInt(totalPriced)} listing berharga valid (di atas 0 sampai ${fmtDec1(cap)} ${cur}; listing tanpa harga dikeluarkan). Garis putus-putus menandai median (aproksimasi bin ${binW} ${cur}); pita lembut menandai IQR (P25–P75).${tailNote}`,
    );

    panel.setTable({
      caption: `Ringkasan distribusi harga per tipe kamar (${cur})`,
      columns: [
        { key: 'rt', label: 'Tipe kamar' },
        { key: 'n', label: 'Listing berharga', numeric: true },
        { key: 'p25', label: 'P25', numeric: true },
        { key: 'med', label: 'Median', numeric: true },
        { key: 'p75', label: 'P75', numeric: true },
      ],
      rows: activeRooms.map((d) => ({
        rt: d.rt,
        n: d.hidden ? `n < ${minN}` : fmtInt(d.n),
        p25: d.hidden ? 'disembunyikan' : fmtDec1(d.p25),
        med: d.hidden ? 'disembunyikan' : fmtDec1(d.med),
        p75: d.hidden ? 'disembunyikan' : fmtDec1(d.p75),
      })),
    });
  }

  return { render };
}
