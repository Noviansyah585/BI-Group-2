import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { isHidden } from '../data/aggregate.js';
import { animMs, fmtInt, fmtPct } from '../utils/format.js';
import { INK, ROOM_COLOR, ROOM_ORDER, ROOM_TEXT } from '../utils/palette.js';

const BINS = d3.range(0, 390, 30); // 0, 30, 60, ..., 360

function binLabel(b) {
  return b >= 360 ? '360–365 hari' : `${b}–${b + 29} hari`;
}

/**
 * V6: histogram availability_365 per tipe kamar (bin 30 hari) dengan penanda 90 dan 180 hari.
 * Sumber: hist_availability.json (tidak berdimensi wilayah & tahun — dinyatakan eksplisit).
 */
export function createAvailabilityPanel(root, { meta, actions }) {
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const panel = createPanel(root, {
    id: 'v6',
    title: 'Sebaran ketersediaan 365 hari ke depan (Sep 2026)',
    unit: 'persen listing dalam tiap tipe kamar per bin 30 hari (dengan penanda 90 dan 180 hari)',
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment'],
    ignores: ['neighbourhood'],
  });

  function render({ st, availability }) {
    if (!availability) return;
    panel.syncScope(st);
    const filtered = availability.filter(
      (r) =>
        (st.roomType === 'ALL' || r.room_type === st.roomType) &&
        (st.hostSegment === 'ALL' || r.host_segment === st.hostSegment),
    );

    const byRoom = new Map();
    for (const r of filtered) {
      let m = byRoom.get(r.room_type);
      if (!m) {
        m = { total: 0, bins: new Map() };
        byRoom.set(r.room_type, m);
      }
      m.total += r.count;
      m.bins.set(r.bin_start, (m.bins.get(r.bin_start) || 0) + r.count);
    }

    const activeRooms = ROOM_ORDER.filter((rt) => byRoom.has(rt) && byRoom.get(rt).total > 0).map((rt) => {
      const m = byRoom.get(rt);
      let ge90 = 0;
      let ge180 = 0;
      for (const [b, cnt] of m.bins.entries()) {
        if (b >= 90) ge90 += cnt;
        if (b >= 180) ge180 += cnt;
      }
      return {
        rt,
        total: m.total,
        hidden: isHidden(m.total, minN),
        bins: m.bins,
        share90: ge90 / m.total,
        share180: ge180 / m.total,
      };
    });

    panel.setSubtitle('Sebaran ketersediaan kalender 365 hari ke depan (Sep 2026)');
    if (!activeRooms.length) {
      panel.setTitle('Sebaran ketersediaan 365 hari ke depan (Sep 2026)');
      panel.message('Tidak ada data ketersediaan pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Ketersediaan 365 hari', columns: [], rows: [] });
      return;
    }

    const visibleRooms = activeRooms.filter((r) => !r.hidden);
    if (visibleRooms.length) {
      const largest = visibleRooms.slice().sort((a, b) => b.total - a.total)[0];
      panel.setTitle(
        `${fmtPct(largest.share180)} listing ${largest.rt} dibuka 180+ hari dalam kalender 365 hari ke depan`,
      );
    } else {
      panel.setTitle('Sebaran ketersediaan 365 hari ke depan (Sep 2026)');
    }

    const body = panel.body;
    body.innerHTML = '';
    const scaleNote = document.createElement('p');
    scaleNote.className = 'panel-subnote';
    scaleNote.textContent = 'Tinggi batang menunjukkan porsi (%) listing pada tiap tipe kamar (bin 30 hari).';
    body.appendChild(scaleNote);
    const width = Math.max(300, body.clientWidth || 540);
    const margin = { top: 22, right: 20, bottom: 28, left: 38 };
    const facetH = 96;
    const gapY = 14;
    const totalH = activeRooms.length * facetH + (activeRooms.length - 1) * gapY + 34;
    const iw = width - margin.left - margin.right;

    // Skala linear berbasis batas hari (0–390) agar garis acuan 90 & 180 hari tepat sejajar dengan sumbu X
    const x = d3.scaleLinear().domain([0, 390]).range([0, iw]);
    const barGap = 2.5;
    const barW = Math.max(4, x(30) - x(0) - barGap);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${totalH}`)
      .attr('width', width)
      .attr('height', totalH)
      .attr('role', 'img')
      .attr('aria-label', 'Histogram ketersediaan 365 hari per tipe kamar dengan penanda 90 dan 180 hari');

    // Garis penanda vertikal 90 dan 180 hari tepat pada batas hari sumbu X
    const refMarks = [
      { day: 90, label: '90 hari' },
      { day: 180, label: '180 hari' },
    ];
    for (const ref of refMarks) {
      const rx = margin.left + x(ref.day);
      svg
        .append('line')
        .attr('x1', rx)
        .attr('x2', rx)
        .attr('y1', 14)
        .attr('y2', totalH - 22)
        .attr('stroke', INK)
        .attr('stroke-width', 1.25)
        .attr('stroke-dasharray', '3 3')
        .attr('opacity', 0.68);
      svg
        .append('text')
        .attr('class', 'lbl-3 lbl-strong')
        .attr('x', rx + 4)
        .attr('y', 11)
        .text(ref.label);
    }

    activeRooms.forEach((item, idx) => {
      const yOffset = 16 + idx * (facetH + gapY);
      const fg = svg.append('g').attr('transform', `translate(${margin.left},${yOffset})`);
      const col = ROOM_COLOR[item.rt];
      const textCol = ROOM_TEXT[item.rt];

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
          .text(`n < ${minN}, disembunyikan`);
        return;
      }

      fg.append('text')
        .attr('class', 'lbl-2')
        .attr('x', iw)
        .attr('y', 14)
        .attr('text-anchor', 'end')
        .text(`90+ hr: ${fmtPct(item.share90)} · 180+ hr: ${fmtPct(item.share180)} · n ${fmtInt(item.total)}`);

      const plotTop = 24;
      const plotH = facetH - plotTop - 8;
      const barData = BINS.map((b) => {
        const cnt = item.bins.get(b) || 0;
        return { b, cnt, pct: cnt / item.total };
      });
      const maxPct = d3.max(barData, (d) => d.pct) || 0.3;
      const yTop = Math.ceil((maxPct * 100) / 10) * 0.1 || 0.2;
      const y = d3.scaleLinear().domain([0, yTop]).range([plotTop + plotH, plotTop]);

      // Skala Y tipis (0% dan puncak) per tipe kamar agar besaran porsi langsung terbaca
      fg.append('g')
        .attr('class', 'axis')
        .call(
          d3
            .axisLeft(y)
            .tickValues([0, yTop])
            .tickSize(3)
            .tickSizeOuter(0)
            .tickFormat((v) => `${Math.round(v * 100)}%`),
        );

      fg.append('line')
        .attr('x1', 0)
        .attr('x2', iw)
        .attr('y1', plotTop + plotH)
        .attr('y2', plotTop + plotH)
        .attr('stroke', '#c9c2b2');

      const dur = animMs(280);
      const bars = fg
        .selectAll('rect.bar')
        .data(barData)
        .join('rect')
        .attr('class', 'bar hit')
        .attr('tabindex', 0)
        .attr('role', 'graphics-symbol')
        .attr('aria-label', (d) => `${item.rt}, ${binLabel(d.b)}: ${fmtInt(d.cnt)} listing (${fmtPct(d.pct)})`)
        .attr('x', (d) => x(d.b) + barGap / 2)
        .attr('y', dur > 0 ? plotTop + plotH : (d) => y(d.pct))
        .attr('width', barW)
        .attr('height', dur > 0 ? 0 : (d) => (d.cnt > 0 ? Math.max(1.5, plotTop + plotH - y(d.pct)) : 0))
        .attr('rx', 1.5)
        .attr('fill', col)
        .attr('fill-opacity', 0.84)
        .on('pointerenter', (evt, d) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 1);
          showTip(
            tipHtml(`${item.rt} · ${binLabel(d.b)}`, [
              ['Jumlah listing', fmtInt(d.cnt)],
              ['Porsi di tipe kamar', fmtPct(d.pct)],
            ]),
            evt,
          );
        })
        .on('pointermove', moveTip)
        .on('pointerleave', (evt) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 0.84);
          hideTip();
        })
        .on('focus', (evt, d) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 1);
          showTip(
            tipHtml(`${item.rt} · ${binLabel(d.b)}`, [
              ['Jumlah listing', fmtInt(d.cnt)],
              ['Porsi di tipe kamar', fmtPct(d.pct)],
            ]),
            anchorAt(svg.node(), margin.left + x(d.b) + barW / 2, yOffset + y(d.pct)),
          );
        })
        .on('blur', (evt) => {
          d3.select(evt.currentTarget).attr('fill-opacity', 0.84);
          hideTip();
        });

      if (dur > 0) {
        bars
          .transition()
          .duration(dur)
          .ease(d3.easeCubicOut)
          .attr('y', (d) => y(d.pct))
          .attr('height', (d) => (d.cnt > 0 ? Math.max(1.5, plotTop + plotH - y(d.pct)) : 0));
      }
    });

    svg
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${margin.left},${totalH - 22})`)
      .call(
        d3
          .axisBottom(x)
          .tickValues([0, 60, 90, 120, 180, 240, 300, 360])
          .tickSizeOuter(0)
          .tickFormat((b) => (b === 360 ? '360+ hr' : String(b))),
      );

    panel.setNote(
      'Kalender Airbnb tidak membedakan malam yang sudah dipesan tamu dan malam yang diblokir oleh host, serta host dapat tidak memperbarui kalendernya.',
    );

    const tableRows = [];
    for (const item of activeRooms) {
      if (item.hidden) continue;
      for (const b of BINS) {
        const cnt = item.bins.get(b) || 0;
        tableRows.push({
          rt: item.rt,
          bin: binLabel(b),
          cnt: fmtInt(cnt),
          pct: fmtPct(cnt / item.total),
        });
      }
    }
    panel.setTable({
      caption: 'Sebaran availability_365 per tipe kamar (bin 30 hari)',
      columns: [
        { key: 'rt', label: 'Tipe kamar' },
        { key: 'bin', label: 'Rentang hari' },
        { key: 'cnt', label: 'Listing', numeric: true },
        { key: 'pct', label: 'Porsi', numeric: true },
      ],
      rows: tableRows,
    });
  }

  return { render };
}
