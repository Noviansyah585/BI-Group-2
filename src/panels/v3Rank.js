import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { buildEntries } from '../data/metrics.js';
import { animMs, fmtInt } from '../utils/format.js';
import { ACCENT, INK } from '../utils/palette.js';

function truncate(text, max) {
  return text.length > max ? `${text.slice(0, max - 1)}…` : text;
}

function cityBenchmark(metricId, allKpi) {
  if (!allKpi) return null;
  if (metricId === 'k1') return { value: allKpi.k1, label: 'Rata-rata Toronto' };
  if (metricId === 'k4') return { value: allKpi.k4, label: 'Median Toronto' };
  if (metricId === 'k6') return { value: allKpi.k6, label: 'Rata-rata Toronto' };
  if (metricId === 'k2') return { value: allKpi.k2, label: 'Rata-rata Toronto' };
  return null;
}

function metricTarget(metricId, meta) {
  const t = meta?.targets;
  if (!t) return null;
  if (metricId === 'k1' && t.k1_commercial_share?.value != null) {
    return { value: t.k1_commercial_share.value, label: 'Target maks.' };
  }
  if (metricId === 'k6' && t.k6_no_license_share?.value != null) {
    return { value: t.k6_no_license_share.value, label: 'Target maks.' };
  }
  return null;
}

/**
 * V3: Daftar peringkat seluruh wilayah tampil (hingga 140 wilayah) yang dapat di-scroll
 * ala ranking kanan Tableau Vincent Vaseghi, lengkap dengan garis acuan rata-rata/median kota.
 */
export function createRankPanel(root, { metrics, meta, nbNames, actions }) {
  const panel = createPanel(root, {
    id: 'v3',
    title: 'Peringkat seluruh wilayah',
    unit: '',
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment'],
    ignores: [],
    extra: 'Gulir untuk melihat semua wilayah · Klik baris untuk filter.',
  });

  const minN = meta.parameters.PRIVACY_MIN_CELL_N;
  const names = nbNames;

  function render({ st, nbAgg, allKpi }) {
    const metric = metrics[st.metric] || metrics.k1;
    const entries = buildEntries(names, nbAgg, metric, minN);
    const shown = entries.filter((e) => e.state === 'value').sort((a, b) => b.value - a.value);

    const bench = cityBenchmark(metric.id, allKpi);
    const target = metricTarget(metric.id, meta);

    panel.setSubtitle(`Peringkat wilayah (${fmtInt(shown.length)}, Sep 2026): ${metric.title.toLowerCase()}`);
    if (shown.length && target != null) {
      const aboveTarget = shown.filter((d) => d.value > target.value).length;
      panel.setTitle(
        `${fmtInt(aboveTarget)} dari ${fmtInt(shown.length)} wilayah melampaui batas target ${metric.tab} (${metric.fmt(target.value)})`,
      );
    } else if (shown.length) {
      const hi = shown[0];
      const lo = shown[shown.length - 1];
      panel.setTitle(
        `Rentang ${metric.tab} antarwilayah berkisar ${metric.fmt(lo.value)} sampai ${metric.fmt(hi.value)}`,
      );
    } else {
      panel.setTitle(`Peringkat wilayah (${fmtInt(shown.length)}, Sep 2026)`);
    }
    panel.setUnit(`${metric.unit} · n = ${metric.nWord}`);

    if (!shown.length) {
      panel.message(`Tidak ada wilayah dengan minimal ${minN} listing pada kombinasi filter ini.`, actions.reset);
      panel.setTable({ caption: 'Peringkat wilayah', columns: [], rows: [] });
      return;
    }

    const body = panel.body;
    body.innerHTML = '';

    const maxVal = Math.max(d3.max(shown, (d) => d.value) || 0, bench?.value || 0, target?.value || 0);

    // Header acuan kota + target M3 di atas daftar scroll
    const refItems = [];
    if (bench != null) {
      refItems.push(`<span class="rank-bench-left"><span class="rank-bench-line" aria-hidden="true"></span><span>${bench.label}: <b>${metric.fmt(bench.value)}</b></span></span>`);
    }
    if (target != null) {
      refItems.push(`<span class="rank-bench-left"><span class="rank-bench-line is-target" aria-hidden="true"></span><span>${target.label}: <b>${metric.fmt(target.value)}</b></span></span>`);
    }
    if (refItems.length) {
      const hdr = document.createElement('div');
      hdr.className = 'rank-bench-bar';
      hdr.innerHTML = `<span class="rank-bench-refs">${refItems.join('')}</span>`;
      body.appendChild(hdr);
    }

    const scrollWrap = document.createElement('div');
    scrollWrap.className = 'rank-scroll-wrap';
    const scroller = document.createElement('div');
    scroller.className = 'rank-scroll';
    scrollWrap.appendChild(scroller);
    body.appendChild(scrollWrap);

    const width = Math.max(290, (body.clientWidth || 420) - 10);
    const compact = width < 400;
    const rankW = 26;
    const labelW = compact ? 116 : width >= 440 ? 176 : 156;
    const rightW = compact ? 86 : 102;
    const rowH = 26;
    const height = shown.length * rowH + 8;
    const barX = rankW + labelW;
    const barMax = Math.max(40, width - barX - rightW);
    const x = d3.scaleLinear().domain([0, maxVal > 0 ? maxVal : 1]).range([0, barMax]);
    const maxChars = Math.floor(labelW / 6.7);

    const svg = d3
      .select(scroller)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('role', 'group')
      .attr('aria-label', `Peringkat ${shown.length} wilayah menurut ${metric.title.toLowerCase()}`);

    const rows = svg
      .selectAll('g.row')
      .data(shown)
      .join('g')
      .attr('class', 'row hit')
      .attr('transform', (_d, i) => `translate(0,${i * rowH + 4})`)
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-pressed', (d) => String(st.neighbourhood === d.name))
      .attr(
        'aria-label',
        (d, i) =>
          `Peringkat ${i + 1}, ${d.name}: ${metric.fmt(d.value)}, ${fmtInt(d.n)} ${metric.nWord}. Tekan Enter untuk menyaring wilayah.`,
      );

    rows.append('title').text((d, i) => `#${i + 1} ${d.name}: ${metric.fmt(d.value)} (${fmtInt(d.n)} ${metric.nWord})`);

    rows
      .append('rect')
      .attr('x', 0)
      .attr('y', -2)
      .attr('width', width)
      .attr('height', rowH - 2)
      .attr('rx', 3)
      .attr('fill', (d) => (st.neighbourhood === d.name ? '#fff1f2' : 'transparent'));

    rows
      .append('text')
      .attr('class', 'lbl-3')
      .attr('x', rankW - 6)
      .attr('y', 14)
      .attr('text-anchor', 'end')
      .text((_d, i) => String(i + 1));

    rows
      .append('text')
      .attr('class', (d) => `lbl${st.neighbourhood === d.name ? ' lbl-strong' : ''}`)
      .attr('x', rankW)
      .attr('y', 14)
      .text((d) => truncate(d.name, maxChars));

    const dur = animMs(300);
    const rankBars = rows
      .append('rect')
      .attr('x', barX)
      .attr('y', 4)
      .attr('height', 12)
      .attr('rx', 2)
      .attr('width', dur > 0 ? 0 : (d) => Math.max(2, x(d.value)))
      .attr('fill', (d) => (st.neighbourhood === d.name ? INK : ACCENT))
      .attr('opacity', (d) => (st.neighbourhood === 'ALL' || st.neighbourhood === d.name ? 0.92 : 0.45));
    if (dur > 0) {
      rankBars.transition().duration(dur).ease(d3.easeCubicOut).attr('width', (d) => Math.max(2, x(d.value)));
    }

    rows
      .append('text')
      .attr('class', 'lbl lbl-strong')
      .attr('x', (d) => barX + Math.max(2, x(d.value)) + 6)
      .attr('y', 14)
      .text((d) => metric.fmt(d.value));

    rows
      .append('text')
      .attr('class', 'lbl-3')
      .attr('x', width - 4)
      .attr('text-anchor', 'end')
      .attr('y', 14)
      .text((d) => `n ${fmtInt(d.n)}`);

    // Garis acuan kota & target M3 diletakkan di atas batang dengan halo putih tipis agar selalu kontras
    const refLayer = svg.append('g').attr('pointer-events', 'none');
    if (bench != null && maxVal > 0) {
      const bx = barX + x(bench.value);
      refLayer.append('line').attr('class', 'rank-bench-halo').attr('x1', bx).attr('x2', bx).attr('y1', 2).attr('y2', height - 4);
      refLayer.append('line').attr('class', 'rank-bench-rule').attr('x1', bx).attr('x2', bx).attr('y1', 2).attr('y2', height - 4);
    }
    if (target != null && maxVal > 0) {
      const tx = barX + x(target.value);
      refLayer.append('line').attr('class', 'rank-bench-halo').attr('x1', tx).attr('x2', tx).attr('y1', 2).attr('y2', height - 4);
      refLayer.append('line').attr('class', 'rank-bench-rule is-target').attr('x1', tx).attr('x2', tx).attr('y1', 2).attr('y2', height - 4);
    }

    const tipFor = (d, rank) =>
      tipHtml(
        d.name,
        [
          ['Peringkat', `${rank} dari ${shown.length} wilayah`],
          [metric.title, metric.fmt(d.value)],
          ...(bench != null ? [[bench.label, metric.fmt(bench.value)]] : []),
          ...(target != null ? [[target.label, metric.fmt(target.value)]] : []),
          [`Dasar (${metric.nWord})`, fmtInt(d.n)],
        ],
        st.neighbourhood === d.name ? 'Klik untuk menghapus filter wilayah.' : 'Klik untuk menyaring halaman ke wilayah ini.',
      );

    rows
      .on('pointerenter', (evt, d) => showTip(tipFor(d, shown.indexOf(d) + 1), evt))
      .on('pointermove', moveTip)
      .on('pointerleave', hideTip)
      .on('focus', (evt, d) => {
        const i = shown.indexOf(d);
        showTip(tipFor(d, i + 1), anchorAt(svg.node(), barX + x(d.value), i * rowH + 14));
      })
      .on('blur', hideTip)
      .on('click', (_e, d) => {
        hideTip();
        actions.pickNeighbourhood(d.name);
      })
      .on('keydown', (e, d) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          hideTip();
          actions.pickNeighbourhood(d.name);
        }
      });

    // Otomatis gulir ke wilayah terpilih bila berada di luar viewport daftar
    if (st.neighbourhood !== 'ALL') {
      const idx = shown.findIndex((e) => e.name === st.neighbourhood);
      if (idx > 6) {
        scroller.scrollTop = Math.max(0, (idx - 3) * rowH);
      }
    }

    const notes = [];
    const omitted = entries.length - shown.length;
    if (omitted > 0) {
      notes.push(`${fmtInt(omitted)} wilayah tidak tampil (tanpa data atau n < ${minN}).`);
    }
    if (metric.estimate) notes.push('Okupansi adalah <b>Estimasi</b>.');
    panel.setNote(notes.join(' '));

    panel.setTable({
      caption: `${metric.title}: seluruh ${shown.length} wilayah`,
      columns: [
        { key: 'rank', label: 'Peringkat', align: 'center' },
        { key: 'name', label: 'Wilayah' },
        { key: 'value', label: metric.title, numeric: true },
        { key: 'n', label: `Dasar (${metric.nWord})`, numeric: true },
      ],
      rows: shown.map((e, i) => ({ rank: i + 1, name: e.name, value: metric.fmt(e.value), n: fmtInt(e.n) })),
    });
  }

  return { render };
}
