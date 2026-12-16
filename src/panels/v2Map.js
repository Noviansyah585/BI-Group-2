import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { buildEntries, METRIC_ORDER } from '../data/metrics.js';
import { animMs, fmtInt } from '../utils/format.js';
import { INK } from '../utils/palette.js';

/** Skala warna sekuensial coral khas Airbnb (5 tingkat, berbasis luminansi & aman buta warna). */
const CHORO_RAMP = ['#fdf2f2', '#f9c5c3', '#f28783', '#de4c52', '#9b1c24'];
const NO_DATA_FILL = '#f3f4f6';
const HIDDEN_FILL = '#e5e7eb';

/** Poligon Danau Ontario (arah jarum jam sesuai konvensi D3 spherical GeoJSON) di sisi selatan pantai Toronto. */
const LAKE_ONTARIO = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [[
      [-79.72, 43.52],
      [-79.72, 43.56],
      [-79.56, 43.59],
      [-79.44, 43.63],
      [-79.32, 43.66],
      [-79.20, 43.74],
      [-79.12, 43.80],
      [-79.02, 43.82],
      [-79.02, 43.52],
      [-79.72, 43.52],
    ]],
  },
};

const ZONE_LABELS = [
  { name: 'Etobicoke', coords: [-79.545, 43.668] },
  { name: 'North York', coords: [-79.415, 43.765] },
  { name: 'York', coords: [-79.475, 43.695] },
  { name: 'Downtown', coords: [-79.383, 43.653] },
  { name: 'Scarborough', coords: [-79.235, 43.755] },
];

const ICON_PLUS = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M8 3.5v9M3.5 8h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const ICON_MINUS = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8h9" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>';
const ICON_RESET = '<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><path d="M3.5 8a4.5 4.5 0 1 1 1.3 3.2M3.5 11.5V8.5h3" stroke="currentColor" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/**
 * V2: Peta Choropleth kartografis 140 wilayah resmi Toronto (`neighbourhoods.geojson`).
 * - Tanpa kotak pembatas luar, menyatu dengan kanvas putih.
 * - Konteks geografis: siluet halus Danau Ontario di selatan & label 5 kawasan utama.
 * - Legenda gradasi kontinu ringkas di pojok kanan bawah peta.
 * - Zoom & pan halus (d3.zoom) + tombol +/−/Reset untuk inspeksi kawasan padat Downtown.
 */
export function createMapPanel(root, { metrics, meta, nbNames, geo, actions }) {
  const controls = `<div class="seg" role="group" aria-label="Metrik peta dan peringkat wilayah">${METRIC_ORDER.map(
    (id) => `<button type="button" data-metric="${id}" aria-pressed="false">${metrics[id].tab}</button>`,
  ).join('')}</div>`;

  const panel = createPanel(root, {
    id: 'v2',
    title: 'Peta sebaran wilayah Toronto',
    unit: '',
    controlsHtml: controls,
    source: meta.attribution,
  });
  panel.setScope({
    follows: ['roomType', 'hostSegment'],
    ignores: [],
    extra: 'Klik wilayah untuk filter global · Gulir atau pakai +/− untuk zoom.',
  });

  panel.root.querySelectorAll('[data-metric]').forEach((b) => {
    b.addEventListener('click', () => actions.setMetric(b.dataset.metric));
  });

  const minN = meta.parameters.PRIVACY_MIN_CELL_N;

  function render({ st, nbAgg }) {
    const metric = metrics[st.metric] || metrics.k1;

    panel.root.querySelectorAll('[data-metric]').forEach((b) => {
      b.setAttribute('aria-pressed', String(b.dataset.metric === metric.id));
    });
    const entries = buildEntries(nbNames, nbAgg, metric, minN);
    const entryByName = new Map(entries.map((e) => [e.name, e]));
    const validEntries = entries.filter((e) => e.state === 'value' && Number.isFinite(e.value)).sort((a, b) => b.value - a.value);
    const validVals = validEntries.map((e) => e.value);

    panel.setSubtitle(`Peta choropleth 140 wilayah (Sep 2026): ${metric.title.toLowerCase()}`);
    if (st.neighbourhood !== 'ALL') {
      const selIdx = validEntries.findIndex((e) => e.name === st.neighbourhood);
      const selEntry = selIdx >= 0 ? validEntries[selIdx] : null;
      if (selEntry) {
        panel.setTitle(
          `${st.neighbourhood} mencatat ${metric.tab} ${metric.fmt(selEntry.value)} (peringkat ${selIdx + 1} dari ${fmtInt(validEntries.length)})`,
        );
      } else {
        panel.setTitle(`Peta wilayah (Sep 2026): ${metric.title.toLowerCase()}`);
      }
    } else if (validEntries.length) {
      const top = validEntries[0];
      panel.setTitle(
        `${top.name} mencatat ${metric.tab} tertinggi (${metric.fmt(top.value)}, n ${fmtInt(top.n)}) di antara ${fmtInt(validEntries.length)} wilayah`,
      );
    } else {
      panel.setTitle(`Peta wilayah (Sep 2026): ${metric.title.toLowerCase()}`);
    }
    panel.setUnit(`140 wilayah resmi · ${metric.unit}`);

    const body = panel.body;
    body.innerHTML = '';

    if (!validVals.length || !geo?.features?.length) {
      panel.message(`Tidak ada wilayah dengan minimal ${minN} listing pada kombinasi filter ini.`, actions.reset);
      panel.setTable({ caption: 'Sebaran wilayah', columns: [], rows: [] });
      return;
    }

    const color = d3.scaleQuantile().domain(validVals).range(CHORO_RAMP);
    const minVal = d3.min(validVals);
    const medVal = d3.median(validVals);
    const maxVal = d3.max(validVals);

    const stage = document.createElement('div');
    stage.className = 'map-stage';
    body.appendChild(stage);

    const width = Math.max(320, body.clientWidth || 640);
    const height = Math.max(410, Math.min(480, Math.round(width * 0.68)));

    const projection = d3.geoMercator().fitExtent(
      [
        [12, 14],
        [width - 12, height - 30],
      ],
      geo,
    );
    const path = d3.geoPath(projection);

    const svg = d3
      .select(stage)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height)
      .attr('class', 'choro-svg')
      .attr('role', 'img')
      .attr('aria-label', `Peta choropleth 140 wilayah Toronto berdasarkan ${metric.title.toLowerCase()}.`);

    const defs = svg.append('defs');
    const clipId = `map-clip-${metric.id}`;
    defs.append('clipPath').attr('id', clipId).append('rect').attr('x', 0).attr('y', 0).attr('width', width).attr('height', height).attr('rx', 4);
    const gradId = `map-grad-${metric.id}`;
    const grad = defs.append('linearGradient').attr('id', gradId).attr('x1', '0%').attr('x2', '100%');
    CHORO_RAMP.forEach((col, i) => {
      grad.append('stop').attr('offset', `${(i / (CHORO_RAMP.length - 1)) * 100}%`).attr('stop-color', col);
    });

    const viewport = svg.append('g').attr('clip-path', `url(#${clipId})`).append('g').attr('class', 'map-viewport');

    // Lapisan air Danau Ontario di sisi selatan (di bawah poligon resmi Toronto)
    viewport
      .append('path')
      .datum(LAKE_ONTARIO)
      .attr('d', path)
      .attr('fill', '#eef5fa')
      .attr('pointer-events', 'none');

    const lakePos = projection([-79.255, 43.62]);
    if (lakePos) {
      viewport
        .append('text')
        .attr('class', 'map-water-lbl')
        .attr('x', lakePos[0])
        .attr('y', lakePos[1])
        .attr('text-anchor', 'middle')
        .attr('pointer-events', 'none')
        .text('Lake Ontario');
    }

    const isSel = (name) => st.neighbourhood === name;
    let currentK = 1;

    const fillFor = (name) => {
      const e = entryByName.get(name);
      if (!e || e.state === 'none') return NO_DATA_FILL;
      if (e.state === 'hidden') return HIDDEN_FILL;
      return color(e.value);
    };

    const tipFor = (name) => {
      const e = entryByName.get(name);
      const t = nbAgg.get(name);
      const nList = t?.n_listing ?? 0;
      if (!e || e.state === 'none') {
        return tipHtml(name, [['Status', 'Tidak ada data pada filter ini']], '');
      }
      if (e.state === 'hidden') {
        return tipHtml(
          name,
          [['Status', `Disembunyikan (n < ${minN})`]],
          'Aturan privasi: sel wilayah dengan kurang dari 5 listing tidak ditampilkan.',
        );
      }
      return tipHtml(
        name,
        [
          [metric.title, metric.fmt(e.value)],
          ['Jumlah listing', fmtInt(nList)],
          ...(metric.nWord !== 'listing' ? [[`Dasar (${metric.nWord})`, fmtInt(e.n)]] : []),
        ],
        isSel(name) ? 'Klik untuk menghapus filter wilayah.' : 'Klik untuk menyaring seluruh dashboard ke wilayah ini.',
      );
    };

    const polyLayer = viewport.append('g');
    const paths = polyLayer
      .selectAll('path.nb-poly')
      .data(geo.features)
      .join('path')
      .attr('class', 'nb-poly hit')
      .attr('d', path)
      .attr('fill', NO_DATA_FILL)
      .attr('stroke', (d) => (isSel(d.properties.neighbourhood) ? INK : '#ffffff'))
      .attr('stroke-width', (d) => (isSel(d.properties.neighbourhood) ? 2 : 0.65))
      .attr('opacity', (d) => (st.neighbourhood === 'ALL' || isSel(d.properties.neighbourhood) ? 1 : 0.42))
      .attr('tabindex', 0)
      .attr('role', 'button')
      .attr('aria-pressed', (d) => String(isSel(d.properties.neighbourhood)))
      .attr('aria-label', (d) => {
        const name = d.properties.neighbourhood;
        const e = entryByName.get(name);
        if (!e || e.state === 'none') return `${name}: tidak ada data`;
        if (e.state === 'hidden') return `${name}: disembunyikan, kurang dari ${minN} listing`;
        return `${name}: ${metric.title} ${metric.fmt(e.value)} (${fmtInt(e.n)} ${metric.nWord})`;
      })
      .on('pointerenter', (evt, d) => {
        const name = d.properties.neighbourhood;
        d3.select(evt.currentTarget)
          .attr('stroke', INK)
          .attr('stroke-width', 1.8 / currentK)
          .attr('opacity', 1)
          .raise();
        showTip(tipFor(name), evt);
      })
      .on('pointermove', moveTip)
      .on('pointerleave', (evt, d) => {
        const name = d.properties.neighbourhood;
        const sel = isSel(name);
        d3.select(evt.currentTarget)
          .attr('stroke', sel ? INK : '#ffffff')
          .attr('stroke-width', (sel ? 2 : 0.65) / currentK)
          .attr('opacity', st.neighbourhood === 'ALL' || sel ? 1 : 0.42);
        if (st.neighbourhood !== 'ALL') {
          paths.filter((f) => isSel(f.properties.neighbourhood)).raise();
        }
        hideTip();
      })
      .on('focus', (evt, d) => {
        const name = d.properties.neighbourhood;
        const [cx, cy] = path.centroid(d);
        d3.select(evt.currentTarget).attr('stroke', INK).attr('stroke-width', 1.8 / currentK).attr('opacity', 1).raise();
        showTip(tipFor(name), anchorAt(svg.node(), cx, cy));
      })
      .on('blur', (evt, d) => {
        const name = d.properties.neighbourhood;
        const sel = isSel(name);
        d3.select(evt.currentTarget)
          .attr('stroke', sel ? INK : '#ffffff')
          .attr('stroke-width', (sel ? 2 : 0.65) / currentK)
          .attr('opacity', st.neighbourhood === 'ALL' || sel ? 1 : 0.42);
        hideTip();
      })
      .on('click', (_evt, d) => {
        hideTip();
        actions.pickNeighbourhood(d.properties.neighbourhood);
      })
      .on('keydown', (evt, d) => {
        if (evt.key === 'Enter' || evt.key === ' ') {
          evt.preventDefault();
          hideTip();
          actions.pickNeighbourhood(d.properties.neighbourhood);
        }
      });

    if (st.neighbourhood !== 'ALL') {
      paths.filter((f) => isSel(f.properties.neighbourhood)).raise();
    }

    paths
      .transition()
      .duration(animMs(280))
      .ease(d3.easeCubicOut)
      .attr('fill', (d) => fillFor(d.properties.neighbourhood));

    // Label 5 kawasan besar Toronto (orientasi geografis halus)
    const labelLayer = viewport.append('g').attr('pointer-events', 'none');
    for (const z of ZONE_LABELS) {
      const pt = projection(z.coords);
      if (!pt) continue;
      labelLayer
        .append('text')
        .attr('class', 'map-zone-lbl')
        .attr('x', pt[0])
        .attr('y', pt[1])
        .attr('text-anchor', 'middle')
        .text(z.name);
    }

    // Label tegas untuk wilayah terpilih
    if (st.neighbourhood !== 'ALL') {
      const selFeat = geo.features.find((f) => f.properties.neighbourhood === st.neighbourhood);
      if (selFeat) {
        const [cx, cy] = path.centroid(selFeat);
        if (Number.isFinite(cx) && Number.isFinite(cy)) {
          labelLayer
            .append('text')
            .attr('class', 'map-sel-lbl')
            .attr('x', Math.max(60, Math.min(width - 60, cx)))
            .attr('y', Math.max(18, cy - 8))
            .attr('text-anchor', 'middle')
            .text(st.neighbourhood);
        }
      }
    }

    // Legenda gradasi kontinu ringkas di pojok kanan bawah peta
    const legW = 164;
    const legX = width - legW - 14;
    const legY = height - 42;
    const legG = svg.append('g').attr('class', 'map-corner-legend').attr('transform', `translate(${legX},${legY})`);
    legG
      .append('rect')
      .attr('x', -10)
      .attr('y', -16)
      .attr('width', legW + 20)
      .attr('height', 50)
      .attr('rx', 4)
      .attr('fill', 'rgba(255,255,255,0.9)');
    legG
      .append('text')
      .attr('class', 'map-leg-cap')
      .attr('x', 0)
      .attr('y', -4)
      .text(metric.tab);
    legG
      .append('rect')
      .attr('x', 0)
      .attr('y', 3)
      .attr('width', legW)
      .attr('height', 8)
      .attr('rx', 2)
      .attr('fill', `url(#${gradId})`);
    legG.append('text').attr('class', 'map-leg-tick').attr('x', 0).attr('y', 23).text(metric.fmt(minVal));
    legG
      .append('text')
      .attr('class', 'map-leg-tick')
      .attr('x', legW / 2)
      .attr('y', 23)
      .attr('text-anchor', 'middle')
      .text(metric.fmt(medVal));
    legG
      .append('text')
      .attr('class', 'map-leg-tick')
      .attr('x', legW)
      .attr('y', 23)
      .attr('text-anchor', 'end')
      .text(metric.fmt(maxVal));

    // Zoom & pan halus untuk inspeksi area padat Downtown
    const zoom = d3
      .zoom()
      .scaleExtent([1, 6])
      .translateExtent([
        [-40, -40],
        [width + 40, height + 40],
      ])
      .on('zoom', (evt) => {
        currentK = evt.transform.k;
        viewport.attr('transform', evt.transform);
        paths.attr('stroke-width', (d) => (isSel(d.properties.neighbourhood) ? 2 : 0.65) / currentK);
        labelLayer.selectAll('.map-zone-lbl').attr('font-size', `${10.5 / Math.sqrt(currentK)}px`);
        labelLayer.selectAll('.map-sel-lbl').attr('font-size', `${11.5 / Math.sqrt(currentK)}px`);
      });

    svg.call(zoom);

    const zoomCtrls = document.createElement('div');
    zoomCtrls.className = 'map-zoom';
    zoomCtrls.setAttribute('role', 'group');
    zoomCtrls.setAttribute('aria-label', 'Kontrol zoom peta');
    zoomCtrls.innerHTML = `
      <button type="button" data-zoom="in" aria-label="Perbesar peta" title="Perbesar">${ICON_PLUS}</button>
      <button type="button" data-zoom="out" aria-label="Perkecil peta" title="Perkecil">${ICON_MINUS}</button>
      <button type="button" data-zoom="reset" aria-label="Reset posisi peta" title="Reset zoom">${ICON_RESET}</button>
    `;
    stage.appendChild(zoomCtrls);

    zoomCtrls.querySelector('[data-zoom="in"]').addEventListener('click', () => {
      svg.transition().duration(200).call(zoom.scaleBy, 1.6);
    });
    zoomCtrls.querySelector('[data-zoom="out"]').addEventListener('click', () => {
      svg.transition().duration(200).call(zoom.scaleBy, 1 / 1.6);
    });
    zoomCtrls.querySelector('[data-zoom="reset"]').addEventListener('click', () => {
      svg.transition().duration(220).call(zoom.transform, d3.zoomIdentity);
    });

    const hiddenCount = entries.filter((e) => e.state === 'hidden').length;
    const noneCount = entries.filter((e) => e.state === 'none').length;
    const notes = [
      `Menampilkan ${fmtInt(validVals.length)} dari ${fmtInt(geo.features.length)} wilayah (skala kuantil 5 tingkat).`,
      hiddenCount ? `${fmtInt(hiddenCount)} disembunyikan (n < ${minN}).` : '',
      noneCount ? `${fmtInt(noneCount)} tanpa data.` : '',
      metric.estimate ? 'Okupansi adalah <b>Estimasi</b>.' : '',
      metric.id === 'k4' ? 'Median dari histogram bin 20.' : '',
    ]
      .filter(Boolean)
      .join(' ');
    panel.setNote(notes);

    panel.setTable({
      caption: `Peta wilayah Toronto: ${metric.title.toLowerCase()}`,
      columns: [
        { key: 'name', label: 'Wilayah' },
        { key: 'n', label: 'Listing', numeric: true },
        { key: 'val', label: metric.title, numeric: true },
      ],
      rows: entries
        .slice()
        .sort((a, b) => (b.value ?? -1) - (a.value ?? -1))
        .map((e) => ({
          name: e.name,
          n: e.state === 'hidden' ? `n < ${minN}` : fmtInt(nbAgg.get(e.name)?.n_listing ?? 0),
          val:
            e.state === 'value'
              ? metric.fmt(e.value)
              : e.state === 'hidden'
                ? `n < ${minN}, disembunyikan`
                : 'tidak ada data',
        })),
    });
  }

  return { render };
}
