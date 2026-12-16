import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { isHidden } from '../data/aggregate.js';
import { animMs, fmtInt, fmtPct } from '../utils/format.js';
import { ROOM_COLOR, ROOM_ORDER } from '../utils/palette.js';

function displayPropName(d) {
  return d.name === 'Lainnya' ? `${d.rt} · Lainnya` : d.name;
}

/**
 * V8: komposisi tipe kamar & kelompok properti memakai diagram batang horizontal terurut.
 * Menggantikan treemap agar seluruh kategori (termasuk Hotel room & Shared room) terbaca utuh tanpa terpotong.
 */
export function createCompositionPanel(root, { meta, actions }) {
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const panel = createPanel(root, {
    id: 'v8',
    title: 'Komposisi tipe kamar & properti (Sep 2026)',
    unit: 'jumlah dan porsi listing menurut kelompok properti, diwarnai berdasarkan tipe kamar',
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment'],
    ignores: ['neighbourhood'],
  });

  function render({ st, property }) {
    if (!property) return;
    panel.syncScope(st);
    const filtered = property.filter(
      (r) =>
        (st.roomType === 'ALL' || r.room_type === st.roomType) &&
        (st.hostSegment === 'ALL' || r.host_segment === st.hostSegment),
    );

    const byKey = new Map();
    const byRoom = new Map();
    let total = 0;
    for (const r of filtered) {
      total += r.n_listing;
      byRoom.set(r.room_type, (byRoom.get(r.room_type) || 0) + r.n_listing);
      const k = `${r.room_type}||${r.property_group}`;
      const cur = byKey.get(k) || { name: r.property_group, rt: r.room_type, n: 0, kom: 0 };
      cur.n += r.n_listing;
      cur.kom += r.n_komersial;
      byKey.set(k, cur);
    }

    if (total === 0) {
      panel.message('Tidak ada listing pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Komposisi tipe kamar & properti', columns: [], rows: [] });
      return;
    }
    if (isHidden(total, minN)) {
      panel.message(`n < ${minN}, disembunyikan. Perluas filter untuk melihat komposisi properti.`, actions.reset);
      panel.setTable({ caption: 'Komposisi tipe kamar & properti', columns: [], rows: [] });
      return;
    }

    const items = [...byKey.values()].filter((d) => d.n > 0).sort((a, b) => b.n - a.n);
    panel.setSubtitle('Komposisi tipe kamar & kelompok properti (Sep 2026)');
    if (items.length >= 2) {
      panel.setTitle(
        `${displayPropName(items[0])} (${fmtPct(items[0].n / total)}) dan ${displayPropName(items[1])} (${fmtPct(items[1].n / total)}) mendominasi pasokan`,
      );
    } else if (items.length === 1) {
      panel.setTitle(`${displayPropName(items[0])} mencakup ${fmtInt(items[0].n)} listing pada filter aktif`);
    } else {
      panel.setTitle('Komposisi tipe kamar & properti (Sep 2026)');
    }

    const body = panel.body;
    body.innerHTML = '';

    // Legenda ringkas tipe kamar di atas grafik
    const keyRow = document.createElement('div');
    keyRow.className = 'keyrow';
    keyRow.innerHTML = ROOM_ORDER.filter((rt) => byRoom.has(rt))
      .map(
        (rt) =>
          `<span class="key-item"><i class="key-swatch" style="background:${ROOM_COLOR[rt]}"></i>${rt} (${fmtPct(byRoom.get(rt) / total)})</span>`,
      )
      .join('');
    body.appendChild(keyRow);

    const width = Math.max(300, body.clientWidth || 620);
    const compact = width < 440;
    const labelW = compact ? 148 : 196;
    const rightW = compact ? 92 : 108;
    const rowH = 26;
    const barMax = Math.max(60, width - labelW - rightW);
    const height = items.length * rowH + 10;
    const maxN = d3.max(items, (d) => d.n) || 1;
    const x = d3.scaleLinear().domain([0, maxN]).range([0, barMax]);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'group')
      .attr('aria-label', 'Diagram batang horizontal komposisi tipe kamar dan kelompok properti');

    const rows = svg
      .selectAll('g.prop-row')
      .data(items)
      .join('g')
      .attr('class', 'prop-row hit')
      .attr('transform', (_d, i) => `translate(0,${i * rowH + 4})`)
      .attr('tabindex', 0)
      .attr('role', 'graphics-symbol')
      .attr(
        'aria-label',
        (d) =>
          `${displayPropName(d)} (${d.rt}): ${fmtInt(d.n)} listing (${fmtPct(d.n / total)}), berpotensi komersial ${fmtPct(d.n ? d.kom / d.n : null)}`,
      );

    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', -2)
      .attr('width', width)
      .attr('height', rowH - 2)
      .attr('rx', 3)
      .attr('fill', 'transparent');

    rows
      .append('text')
      .attr('class', 'lbl')
      .attr('x', 0)
      .attr('y', 14)
      .text((d) => {
        const lbl = displayPropName(d);
        const maxC = Math.floor(labelW / 6.7);
        return lbl.length > maxC ? `${lbl.slice(0, maxC - 1)}…` : lbl;
      });

    rows.append('title').text((d) => `${displayPropName(d)} (${d.rt}): ${fmtInt(d.n)} listing (${fmtPct(d.n / total)})`);

    const dur = animMs(300);
    const propBars = rows
      .append('rect')
      .attr('x', labelW)
      .attr('y', 4)
      .attr('height', 12)
      .attr('rx', 2)
      .attr('width', dur > 0 ? 0 : (d) => Math.max(3, x(d.n)))
      .attr('fill', (d) => ROOM_COLOR[d.rt])
      .attr('opacity', 0.88);
    if (dur > 0) {
      propBars.transition().duration(dur).ease(d3.easeCubicOut).attr('width', (d) => Math.max(3, x(d.n)));
    }

    rows
      .append('text')
      .attr('class', 'lbl-2 lbl-strong')
      .attr('x', (d) => labelW + Math.max(3, x(d.n)) + 7)
      .attr('y', 14)
      .text((d) => `${fmtInt(d.n)} (${fmtPct(d.n / total)})`);

    const tipFor = (d) =>
      tipHtml(displayPropName(d), [
        ['Tipe kamar', d.rt, ROOM_COLOR[d.rt]],
        ['Jumlah listing', fmtInt(d.n)],
        ['Porsi total', fmtPct(d.n / total)],
        ['Berpotensi komersial', fmtPct(d.n ? d.kom / d.n : null)],
      ]);

    rows
      .on('pointerenter', (evt, d) => {
        rows.attr('opacity', (o) => (o === d ? 1 : 0.55));
        showTip(tipFor(d), evt);
      })
      .on('pointermove', moveTip)
      .on('pointerleave', () => {
        rows.attr('opacity', 1);
        hideTip();
      })
      .on('focus', (_evt, d) => {
        rows.attr('opacity', (o) => (o === d ? 1 : 0.55));
        const idx = items.indexOf(d);
        showTip(tipFor(d), anchorAt(svg.node(), labelW + Math.max(3, x(d.n)), idx * rowH + 14));
      })
      .on('blur', () => {
        rows.attr('opacity', 1);
        hideTip();
      });

    panel.setNote(
      'Menampilkan 10 kelompok properti terbanyak plus kategori "Lainnya" per tipe kamar agar kategori kecil seperti Hotel room dan Shared room tetap terbaca jelas.',
    );

    panel.setTable({
      caption: 'Komposisi tipe kamar dan kelompok properti',
      columns: [
        { key: 'rt', label: 'Tipe kamar' },
        { key: 'pg', label: 'Kelompok properti' },
        { key: 'n', label: 'Listing', numeric: true },
        { key: 'share', label: 'Porsi', numeric: true },
        { key: 'kom', label: 'Berpotensi komersial', numeric: true },
      ],
      rows: items.map((d) => ({
        rt: d.rt,
        pg: d.name,
        n: fmtInt(d.n),
        share: fmtPct(d.n / total),
        kom: fmtPct(d.n ? d.kom / d.n : null),
      })),
    });
  }

  return { render };
}
