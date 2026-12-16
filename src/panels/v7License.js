import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { isHidden } from '../data/aggregate.js';
import { animMs, fmtInt, fmtPct } from '../utils/format.js';
import { HOST_LABEL, HOST_ORDER, inkOn, LICENSE_COLOR, LICENSE_ORDER, ROOM_ORDER } from '../utils/palette.js';

/**
 * V7: status kelengkapan nomor lisensi (batang bertumpuk 100%) per tipe kamar atau per segmen host.
 * Bahasa netral ("Tercantum (STR)", "Tidak tercantum", "Dikecualikan (Exempt)", "Lainnya").
 */
export function createLicensePanel(root, { meta, actions }) {
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const controls = `<div class="seg" role="group" aria-label="Pengelompokan status lisensi">
      <button type="button" data-by="room" aria-pressed="true">Per tipe kamar</button>
      <button type="button" data-by="host" aria-pressed="false">Per segmen host</button>
    </div>`;

  const panel = createPanel(root, {
    id: 'v7',
    title: 'Status kelengkapan nomor lisensi (Sep 2026)',
    unit: 'persen listing pada tiap kelompok (batang bertumpuk 100%)',
    controlsHtml: controls,
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment'],
    ignores: ['neighbourhood'],
  });

  let groupBy = 'room';
  let last = null;
  panel.root.querySelectorAll('[data-by]').forEach((b) =>
    b.addEventListener('click', () => {
      groupBy = b.dataset.by;
      panel.root.querySelectorAll('[data-by]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (last) render(last);
    }),
  );

  function render(args) {
    last = args;
    const { st, license } = args;
    if (!license) return;
    panel.syncScope(st);
    const filtered = license.filter(
      (r) =>
        (st.roomType === 'ALL' || r.room_type === st.roomType) &&
        (st.hostSegment === 'ALL' || r.host_segment === st.hostSegment),
    );

    const order = groupBy === 'room' ? ROOM_ORDER : HOST_ORDER;
    const labelOf = (k) => (groupBy === 'room' ? k : HOST_LABEL[k]);
    const keyOf = (r) => (groupBy === 'room' ? r.room_type : r.host_segment);

    const byKey = new Map();
    for (const r of filtered) {
      const k = keyOf(r);
      let entry = byKey.get(k);
      if (!entry) {
        entry = { key: k, total: 0, cats: Object.fromEntries(LICENSE_ORDER.map((c) => [c, 0])) };
        byKey.set(k, entry);
      }
      entry.total += r.count;
      entry.cats[r.license_category] = (entry.cats[r.license_category] || 0) + r.count;
    }

    panel.setSubtitle(
      `Status kelengkapan nomor lisensi per ${groupBy === 'room' ? 'tipe kamar' : 'segmen host'} (Sep 2026)`,
    );
    const items = order.map((k) => byKey.get(k)).filter((d) => d && d.total > 0);
    if (!items.length) {
      panel.setTitle('Status kelengkapan nomor lisensi (Sep 2026)');
      panel.message('Tidak ada data status lisensi pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Status lisensi', columns: [], rows: [] });
      return;
    }

    const visibleItems = items.filter((d) => !isHidden(d.total, minN));
    if (visibleItems.length) {
      const topNoLic = visibleItems
        .map((d) => ({ label: labelOf(d.key), share: (d.cats['Tidak tercantum'] || 0) / d.total }))
        .sort((a, b) => b.share - a.share)[0];
      const prefix = groupBy === 'host' ? `Host ${topNoLic.label}` : topNoLic.label;
      panel.setTitle(`${prefix} mencatat porsi tanpa nomor lisensi tertinggi (${fmtPct(topNoLic.share)})`);
    } else {
      panel.setTitle('Status kelengkapan nomor lisensi (Sep 2026)');
    }

    const body = panel.body;
    body.innerHTML = '';

    // Kunci warna ringkas di atas batang
    const keyRow = document.createElement('div');
    keyRow.className = 'keyrow';
    keyRow.innerHTML = LICENSE_ORDER.map(
      (c) => `<span class="key-item"><i class="key-swatch" style="background:${LICENSE_COLOR[c]}"></i>${c}</span>`,
    ).join('');
    body.appendChild(keyRow);

    const subNote = document.createElement('p');
    subNote.className = 'panel-subnote';
    subNote.textContent = 'Catatan: kategori tidak tercantum mencakup pula listing sewa jangka panjang (28+ malam).';
    body.appendChild(subNote);

    const width = Math.max(300, body.clientWidth || 460);
    const labelW = width < 430 ? 104 : 132;
    const rightW = 76;
    const rowH = 44;
    const topPad = 18;
    const barW = Math.max(80, width - labelW - rightW);
    const height = topPad + items.length * rowH + 26;
    const x = d3.scaleLinear().domain([0, 1]).range([0, barW]);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'img')
      .attr('aria-label', `Batang bertumpuk 100 persen status kelengkapan nomor lisensi per ${groupBy === 'room' ? 'tipe kamar' : 'segmen host'}`);

    svg
      .append('text')
      .attr('class', 'lbl-3 lbl-strong')
      .attr('x', width - 2)
      .attr('y', 12)
      .attr('text-anchor', 'end')
      .text('Tanpa lisensi');

    items.forEach((d, i) => {
      const y0 = topPad + i * rowH + 4;
      const g = svg.append('g').attr('transform', `translate(0,${y0})`);
      const hidden = isHidden(d.total, minN);

      g.append('text')
        .attr('class', 'lbl lbl-strong')
        .attr('x', 0)
        .attr('y', 16)
        .text(labelOf(d.key));
      g.append('text')
        .attr('class', 'lbl-3')
        .attr('x', 0)
        .attr('y', 30)
        .text(`n ${fmtInt(d.total)}`);

      if (hidden) {
        g.append('text')
          .attr('class', 'lbl-2')
          .attr('x', labelW)
          .attr('y', 22)
          .text(`n < ${minN}, disembunyikan`);
        return;
      }

      let acc = 0;
      const segs = LICENSE_ORDER.map((cat) => {
        const cnt = d.cats[cat] || 0;
        const share = cnt / d.total;
        const start = acc;
        acc += share;
        return { cat, cnt, share, start, end: acc };
      }).filter((s) => s.cnt > 0);

      const dur = animMs(280);
      for (const s of segs) {
        const sx = labelW + x(s.start);
        const sw = Math.max(1.5, x(s.end) - x(s.start));
        const fill = LICENSE_COLOR[s.cat];

        const rect = g
          .append('rect')
          .attr('class', 'hit')
          .attr('tabindex', 0)
          .attr('role', 'graphics-symbol')
          .attr('aria-label', `${labelOf(d.key)}, ${s.cat}: ${fmtPct(s.share)} (${fmtInt(s.cnt)} listing)`)
          .attr('x', sx)
          .attr('y', 5)
          .attr('width', dur > 0 ? 0 : sw)
          .attr('height', 24)
          .attr('fill', fill)
          .attr('stroke', '#ffffff')
          .attr('stroke-width', 0.8);

        if (dur > 0) {
          rect.transition().duration(dur).ease(d3.easeCubicOut).attr('width', sw);
        }

        const tip = () =>
          tipHtml(
            `${labelOf(d.key)} · ${s.cat}`,
            [
              ['Porsi', fmtPct(s.share)],
              ['Jumlah listing', fmtInt(s.cnt)],
              ['Total kelompok', fmtInt(d.total)],
            ],
            'Status kelengkapan pencantuman nomor lisensi pada data listing.',
          );

        rect
          .on('pointerenter', (evt) => showTip(tip(), evt))
          .on('pointermove', moveTip)
          .on('pointerleave', hideTip)
          .on('focus', () => showTip(tip(), anchorAt(svg.node(), sx + sw / 2, y0 + 17)))
          .on('blur', hideTip);

        if (sw >= 42) {
          g.append('text')
            .attr('x', sx + sw / 2)
            .attr('y', 21)
            .attr('text-anchor', 'middle')
            .attr('pointer-events', 'none')
            .attr('font-size', '11px')
            .attr('font-weight', '600')
            .attr('fill', inkOn(fill))
            .text(`${Math.round(s.share * 100)}%`);
        }
      }

      // Label kanan: porsi "Tidak tercantum" (K6) agar cepat dibaca
      const noLicShare = (d.cats['Tidak tercantum'] || 0) / d.total;
      g.append('text')
        .attr('class', 'lbl-2 lbl-strong')
        .attr('x', width - 2)
        .attr('y', 21)
        .attr('text-anchor', 'end')
        .text(fmtPct(noLicShare));
    });

    svg
      .append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(${labelW},${topPad + items.length * rowH + 2})`)
      .call(
        d3
          .axisBottom(x)
          .tickValues([0, 0.25, 0.5, 0.75, 1])
          .tickSizeOuter(0)
          .tickFormat((v) => `${Math.round(v * 100)}%`),
      );

    panel.setNote(
      'Kolom kanan menampilkan porsi "Tidak tercantum" (K6). Listing tanpa nomor lisensi mencakup pula sewa jangka panjang (28 malam ke atas) atau kategori lain yang mungkin dikecualikan dari registrasi STR.',
    );

    panel.setTable({
      caption: `Status nomor lisensi per ${groupBy === 'room' ? 'tipe kamar' : 'segmen host'}`,
      columns: [
        { key: 'grp', label: groupBy === 'room' ? 'Tipe kamar' : 'Segmen host' },
        { key: 'total', label: 'Total', numeric: true },
        ...LICENSE_ORDER.map((c) => ({ key: c, label: c, numeric: true })),
      ],
      rows: items.map((d) => {
        const hidden = isHidden(d.total, minN);
        return {
          grp: labelOf(d.key),
          total: hidden ? `n < ${minN}` : fmtInt(d.total),
          ...Object.fromEntries(
            LICENSE_ORDER.map((c) => [c, hidden ? 'disembunyikan' : fmtPct((d.cats[c] || 0) / d.total)]),
          ),
        };
      }),
    });
  }

  return { render };
}
