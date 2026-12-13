import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, esc, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { emptyTotals, groupTotals, isHidden, totals } from '../data/aggregate.js';
import { fmtInt, fmtPct } from '../utils/format.js';
import { HOST_LABEL, HOST_ORDER, NEUTRAL_BAR, SERIES_ALT } from '../utils/palette.js';

/**
 * V4: konsentrasi host. Per pita ukuran host, dua batang: porsi listing dan porsi estimasi pendapatan.
 * Tanpa nama atau ID host. Ini indikator, bukan penilaian hukum.
 */
export function createHostPanel(root, { meta, actions }) {
  const panel = createPanel(root, {
    id: 'v4',
    title: 'Konsentrasi host (Sep 2026)',
    unit: 'persen dari total listing dan dari total estimasi pendapatan, per pita jumlah listing host',
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'neighbourhood'],
    ignores: [],
    extra: 'Keempat pita selalu tampil; pita terpilih diberi tanda. Klik pita untuk menyaring segmen host.',
  });
  const minN = meta.parameters.PRIVACY_MIN_CELL_N;

  function render({ st, rows }) {
    const all = totals(rows);
    if (all.n_listing === 0) {
      panel.message('Tidak ada listing pada kombinasi filter ini.', actions.reset);
      panel.setTable({ caption: 'Konsentrasi host', columns: [], rows: [] });
      return;
    }
    if (isHidden(all.n_listing, minN)) {
      panel.message(`n < ${minN}, disembunyikan. Perluas filter untuk melihat konsentrasi host.`, actions.reset);
      panel.setTable({ caption: 'Konsentrasi host', columns: [], rows: [] });
      return;
    }

    const by = groupTotals(rows, (r) => r.host_segment);
    const items = HOST_ORDER.map((seg) => {
      const t = by.get(seg) || emptyTotals();
      return {
        seg,
        n: t.n_listing,
        hidden: isHidden(t.n_listing, minN),
        shareL: all.n_listing ? t.n_listing / all.n_listing : null,
        shareR: all.sum_revenue ? t.sum_revenue / all.sum_revenue : null,
      };
    });

    const body = panel.body;
    body.innerHTML = '';

    // Kalimat pembuka dihitung dari data, bukan ditulis tangan.
    const top = items[items.length - 1];
    const lead = document.createElement('p');
    lead.className = 'chart-lead';
    if (!top.hidden && top.n > 0 && top.shareR != null) {
      lead.innerHTML = `Host dengan <b>${esc(HOST_LABEL[top.seg])}</b> mengelola <b>${fmtPct(top.shareL)}</b> listing dan menyumbang <b>${fmtPct(top.shareR)}</b> estimasi pendapatan pada filter ini.`;
    } else {
      lead.textContent = 'Pita host terbesar tidak punya cukup listing untuk diringkas pada filter ini.';
    }
    body.appendChild(lead);

    const keyRow = document.createElement('div');
    keyRow.className = 'keyrow keyrow-split';
    keyRow.innerHTML = `
      <span class="keyrow-items">
        <span class="key-item"><i class="key-swatch" style="background:${NEUTRAL_BAR}"></i>Porsi listing</span>
        <span class="key-item"><i class="key-swatch" style="background:${SERIES_ALT}"></i>Porsi estimasi pendapatan</span>
      </span>
      <span class="panel-hint">Klik pita host untuk menyaring</span>
    `;
    body.appendChild(keyRow);

    const width = Math.max(300, body.clientWidth || 440);
    const compact = width < 420;
    const labelW = compact ? 92 : 112;
    const bandH = 62;
    const height = items.length * bandH + 6;
    const maxShare = d3.max(items, (d) => Math.max(d.shareL || 0, d.shareR || 0)) || 1;
    const barMax = Math.max(80, width - labelW - 58);
    const x = d3.scaleLinear().domain([0, maxShare]).range([0, barMax]);

    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'group')
      .attr('aria-label', 'Porsi listing dan porsi estimasi pendapatan per pita ukuran host');

    const g = svg
      .selectAll('g.band')
      .data(items)
      .join('g')
      .attr('class', 'band hit')
      .attr('transform', (_d, i) => `translate(0,${i * bandH + 3})`)
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-pressed', (d) => String(st.hostSegment === d.seg))
      .attr('aria-label', (d) =>
        d.hidden
          ? `${HOST_LABEL[d.seg]}: n < ${minN}, disembunyikan`
          : `${HOST_LABEL[d.seg]}: ${fmtPct(d.shareL)} listing, ${fmtPct(d.shareR)} estimasi pendapatan. Tekan Enter untuk menyaring segmen host.`,
      );

    g.append('rect')
      .attr('x', 0)
      .attr('y', 0)
      .attr('width', width)
      .attr('height', bandH - 6)
      .attr('rx', 4)
      .attr('fill', (d) => (st.hostSegment === d.seg ? '#e6eef3' : 'transparent'));

    g.append('text')
      .attr('class', (d) => `lbl${st.hostSegment === d.seg ? ' lbl-strong' : ''}`)
      .attr('x', 8)
      .attr('y', 25)
      .text((d) => HOST_LABEL[d.seg]);
    g.append('text')
      .attr('class', 'lbl-3')
      .attr('x', 8)
      .attr('y', 41)
      .text((d) => `n ${fmtInt(d.n)} listing`);

    const bars = [
      { key: 'shareL', y: 12, color: NEUTRAL_BAR, label: 'listing' },
      { key: 'shareR', y: 32, color: SERIES_ALT, label: 'estimasi pendapatan' },
    ];
    for (const b of bars) {
      g.filter((d) => !d.hidden && d.n > 0 && d[b.key] != null)
        .append('rect')
        .attr('x', labelW)
        .attr('y', b.y)
        .attr('height', 14)
        .attr('rx', 2)
        .attr('width', (d) => Math.max(2, x(d[b.key])))
        .attr('fill', b.color);
      g.filter((d) => !d.hidden && d.n > 0 && d[b.key] != null)
        .append('text')
        .attr('class', 'lbl lbl-strong')
        .attr('x', (d) => labelW + Math.max(2, x(d[b.key])) + 6)
        .attr('y', b.y + 11.5)
        .text((d) => fmtPct(d[b.key]));
    }
    g.filter((d) => d.hidden)
      .append('text')
      .attr('class', 'lbl-2')
      .attr('x', labelW)
      .attr('y', 28)
      .text(`n < ${minN}, disembunyikan`);
    g.filter((d) => !d.hidden && d.n === 0)
      .append('text')
      .attr('class', 'lbl-3')
      .attr('x', labelW)
      .attr('y', 28)
      .text('Tidak ada listing');

    const tipFor = (d) =>
      d.hidden
        ? tipHtml(HOST_LABEL[d.seg], [['Status', `n < ${minN}, disembunyikan`]])
        : tipHtml(
            HOST_LABEL[d.seg],
            [
              ['Listing', fmtInt(d.n)],
              ['Porsi listing', fmtPct(d.shareL)],
              ['Porsi estimasi pendapatan', fmtPct(d.shareR)],
            ],
            st.hostSegment === d.seg ? 'Klik untuk menghapus filter segmen host.' : 'Klik untuk menyaring halaman ke segmen host ini.',
          );

    g.on('pointerenter', (evt, d) => showTip(tipFor(d), evt))
      .on('pointermove', moveTip)
      .on('pointerleave', hideTip)
      .on('focus', (_e, d) => showTip(tipFor(d), anchorAt(svg.node(), labelW + 60, items.indexOf(d) * bandH + 30)))
      .on('blur', hideTip)
      .on('click', (_e, d) => {
        hideTip();
        actions.pickHostSegment(d.seg);
      })
      .on('keydown', (e, d) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          hideTip();
          actions.pickHostSegment(d.seg);
        }
      });

    const priced = all.n_revenue;
    panel.setNote(
      `Pita ukuran host berasal dari jumlah listing yang dikelola host yang sama tanpa menampilkan nama atau ID host. Porsi pendapatan adalah <b>Estimasi</b> untuk ${fmtInt(priced)} listing berharga valid. Grafik ini merangkum pola konsentrasi unit per segmen host.`,
    );

    panel.setTable({
      caption: 'Konsentrasi host per pita ukuran',
      columns: [
        { key: 'seg', label: 'Pita host' },
        { key: 'n', label: 'Listing', numeric: true },
        { key: 'l', label: 'Porsi listing', numeric: true },
        { key: 'r', label: 'Porsi estimasi pendapatan', numeric: true },
      ],
      rows: items.map((d) => ({
        seg: HOST_LABEL[d.seg],
        n: d.hidden ? `n < ${minN}` : fmtInt(d.n),
        l: d.hidden ? 'disembunyikan' : fmtPct(d.shareL),
        r: d.hidden ? 'disembunyikan' : fmtPct(d.shareR),
      })),
    });
  }

  return { render };
}
