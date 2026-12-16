import * as d3 from 'd3';
import { createPanel } from '../components/panel.js';
import { anchorAt, hideTip, moveTip, showTip, tipHtml } from '../components/tooltip.js';
import { animMs, fmtAxisCompact, fmtCompact, fmtInt, fmtYm, MONTHS_LONG, MONTHS_SHORT } from '../utils/format.js';
import { INK_2, ROOM_COLOR, ROOM_ORDER, ROOM_TEXT, SERIES_ALT } from '../utils/palette.js';

const DEFAULT_START_YEAR = 2019;

const ymOf = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
const parseYm = (ym) => new Date(Number(ym.slice(0, 4)), Number(ym.slice(5, 7)) - 1, 1);

/** Hindari tabrakan label di ujung garis dengan pass maju dan mundur. */
function spreadLabels(items, minGap, lo, hi) {
  const s = items.slice().sort((a, b) => a.y - b.y);
  for (let i = 1; i < s.length; i++) if (s[i].y - s[i - 1].y < minGap) s[i].y = s[i - 1].y + minGap;
  if (s.length && s[s.length - 1].y > hi) {
    s[s.length - 1].y = hi;
    for (let i = s.length - 2; i >= 0; i--) {
      if (s[i + 1].y - s[i].y < minGap) s[i].y = s[i + 1].y - minGap;
    }
  }
  s.forEach((d) => (d.y = Math.max(lo, d.y)));
  return s;
}

/**
 * V1: aktivitas ulasan per bulan (proksi permintaan, bukan pemesanan).
 * Mode "Garis waktu": satu garis per tipe kamar. Mode "Tumpuk per tahun": bulan 1–12, satu garis per tahun.
 */
export function createReviewsPanel(root, { meta, actions }) {
  const controls = `
    <div class="seg" role="group" aria-label="Mode tampilan tren ulasan">
      <button type="button" data-mode="timeline" aria-pressed="true">Garis waktu</button>
      <button type="button" data-mode="years" aria-pressed="false">Tumpuk per tahun</button>
    </div>
    <div class="panel-year-ctrl" role="group" aria-label="Rentang tahun ulasan">
      <span class="panel-ctrl-lbl">Tahun</span>
      <select data-role="year-from" class="select select-year" aria-label="Dari tahun"></select>
      <span class="year-dash" aria-hidden="true">–</span>
      <select data-role="year-to" class="select select-year" aria-label="Sampai tahun"></select>
    </div>`;
  const panel = createPanel(root, {
    id: 'v1',
    title: 'Aktivitas ulasan per bulan',
    unit: 'jumlah ulasan baru per bulan (proksi aktivitas permintaan tamu)',
    controlsHtml: controls,
    source: meta.attribution,
  });
  panel.setScope({ follows: ['roomType', 'hostSegment', 'year'], ignores: ['neighbourhood'] });

  const selFrom = panel.root.querySelector('[data-role="year-from"]');
  const selTo = panel.root.querySelector('[data-role="year-to"]');
  const yearCtrl = panel.root.querySelector('.panel-year-ctrl');

  const lastIso = meta.reviews_period.to; // mis. 2026-09-18
  const lastYm = lastIso.slice(0, 7);
  const lastDay = Number(lastIso.slice(8, 10));
  const lastMonthDays = new Date(Number(lastIso.slice(0, 4)), Number(lastIso.slice(5, 7)), 0).getDate();
  const partial = lastDay < lastMonthDays;

  let mode = 'timeline';
  let last = null;
  let yearsInit = false;
  let minYear = Number(meta.reviews_period.from.slice(0, 4));
  let maxYear = Number(meta.reviews_period.to.slice(0, 4));

  panel.root.querySelectorAll('[data-mode]').forEach((b) =>
    b.addEventListener('click', () => {
      mode = b.dataset.mode;
      panel.root.querySelectorAll('[data-mode]').forEach((x) => x.setAttribute('aria-pressed', String(x === b)));
      if (last) render(last);
    }),
  );

  selFrom.addEventListener('change', (e) => {
    const yf = Number(e.target.value);
    const yt = last?.st?.yearTo ?? maxYear;
    actions.setYearRange(yf, Math.max(yf, yt));
  });
  selTo.addEventListener('change', (e) => {
    const yt = Number(e.target.value);
    const defaultFrom = Math.max(minYear, DEFAULT_START_YEAR);
    const yf = last?.st?.yearFrom ?? defaultFrom;
    actions.setYearRange(Math.min(yf, yt), yt);
  });

  function render(args) {
    last = args;
    const { st, monthly } = args;
    if (!monthly || !monthly.length) return;
    panel.syncScope(st);

    if (!yearsInit) {
      yearsInit = true;
      const years = [...new Set(monthly.map((r) => r.year))].sort((a, b) => a - b);
      minYear = years[0];
      maxYear = years[years.length - 1];
      const opts = years.map((y) => `<option value="${y}">${y}</option>`).join('');
      selFrom.innerHTML = opts;
      selTo.innerHTML = opts;
    }

    const defaultFrom = Math.max(minYear, DEFAULT_START_YEAR);
    const yf = Math.max(minYear, Math.min(maxYear, st.yearFrom ?? defaultFrom));
    const yt = Math.max(yf, Math.min(maxYear, st.yearTo ?? maxYear));
    selFrom.value = String(yf);
    selTo.value = String(yt);
    yearCtrl.classList.toggle('is-active', st.yearFrom != null || st.yearTo != null);

    const rows = monthly.filter(
      (r) =>
        r.year >= yf &&
        r.year <= yt &&
        (st.roomType === 'ALL' || r.room_type === st.roomType) &&
        (st.hostSegment === 'ALL' || r.host_segment === st.hostSegment),
    );
    if (!rows.length) {
      panel.message('Tidak ada ulasan pada kombinasi filter dan rentang tahun ini.', actions.reset);
      panel.setTable({ caption: 'Aktivitas ulasan', columns: [], rows: [] });
      return;
    }
    if (mode === 'timeline') drawTimeline(rows, st, yf, yt);
    else drawYears(rows, st, yf, yt);
  }

  const noteText = () =>
    `Hanya listing yang masih aktif pada Sep 2026 yang punya ulasan di sini (bias penyintas), sehingga tahun lama tampak lebih rendah dari kenyataan.${
      partial ? ` ${fmtYm(lastYm)} baru tercatat sampai tanggal ${lastDay}, jadi titik terakhir parsial.` : ''
    } Angka ini mencatat aktivitas ulasan tamu dari waktu ke waktu.`;

  function frame(body, withLabelRoom, subnoteText = '') {
    body.innerHTML = '';
    if (subnoteText) {
      const p = document.createElement('p');
      p.className = 'panel-subnote';
      p.textContent = subnoteText;
      body.appendChild(p);
    }
    const width = Math.max(320, body.clientWidth || 640);
    const margin = { top: 20, right: withLabelRoom, bottom: 30, left: 48 };
    const height = 318;
    const svg = d3
      .select(body)
      .append('svg')
      .attr('viewBox', `0 0 ${width} ${height}`)
      .attr('width', width)
      .attr('height', height);
    const g = svg.append('g').attr('transform', `translate(${margin.left},${margin.top})`);
    return {
      svg,
      g,
      margin,
      width,
      height,
      iw: width - margin.left - margin.right,
      ih: height - margin.top - margin.bottom,
    };
  }

  function drawTimeline(rows, st, yf, yt) {
    const rooms = ROOM_ORDER.filter((rt) => st.roomType === 'ALL' || rt === st.roomType);
    const byRoom = new Map(rooms.map((rt) => [rt, new Map()]));
    const byMonthTotal = new Map();
    for (const r of rows) {
      const m = byRoom.get(r.room_type);
      if (m) m.set(r.ym, (m.get(r.ym) || 0) + r.reviews);
      byMonthTotal.set(r.ym, (byMonthTotal.get(r.ym) || 0) + r.reviews);
    }
    const first = d3.min(rows, (r) => r.ym);
    const lastRow = d3.max(rows, (r) => r.ym);
    const months = d3.timeMonth.range(parseYm(first), d3.timeMonth.offset(parseYm(lastRow), 1));
    const series = rooms
      .map((rt) => ({
        key: rt,
        total: d3.sum(months, (d) => byRoom.get(rt).get(ymOf(d)) || 0),
        values: months.map((d) => ({ date: d, ym: ymOf(d), v: byRoom.get(rt).get(ymOf(d)) || 0 })),
      }))
      .filter((s) => s.total > 0);

    const hasPartialEnd = partial && lastRow === lastYm;
    const completeMonths = [...byMonthTotal.entries()].filter(([ym]) => !(partial && ym === lastYm));
    const peakPair = (completeMonths.length ? completeMonths : [...byMonthTotal.entries()]).sort((a, b) => b[1] - a[1])[0];
    const leadSeries = series.slice().sort((a, b) => b.total - a.total)[0];
    if (peakPair && leadSeries) {
      panel.setTitle(
        `Aktivitas ulasan memuncak pada ${fmtYm(peakPair[0])} (${fmtCompact(peakPair[1])}), didominasi ${leadSeries.key}`,
      );
    } else {
      panel.setTitle(`Aktivitas ulasan per bulan menurut tipe kamar (${yf}–${yt})`);
    }
    panel.setSubtitle(`Tren aktivitas ulasan per bulan menurut tipe kamar (${yf}–${yt})`);
    const inlineCue = hasPartialEnd
      ? `Hanya mencakup listing aktif pada Sep 2026 (bias penyintas). Garis putus-putus menandai ${fmtYm(lastYm)} parsial s.d. ${lastDay} Sep.`
      : 'Hanya mencakup listing yang masih aktif pada Sep 2026 (bias penyintas).';

    const { svg, g, margin, iw, ih, height } = frame(panel.body, 130, inlineCue);
    const x = d3.scaleTime().range([0, iw]);
    const dom = d3.extent(months);
    if (+dom[0] === +dom[1]) dom[1] = d3.timeMonth.offset(dom[1], 1);
    x.domain(dom);
    const ymax = d3.max(series, (s) => d3.max(s.values, (d) => d.v)) || 1;
    const y = d3.scaleLinear().domain([0, ymax * 1.06]).nice().range([ih, 0]);

    g.append('g').attr('class', 'gridline').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    const spanYears = months.length / 12;
    const tickVals =
      spanYears > 3
        ? x.ticks(d3.timeYear.every(Math.max(1, Math.round(spanYears / Math.max(2, iw / 78)))))
        : x.ticks(d3.timeMonth.every(Math.max(1, Math.round(months.length / Math.max(2, iw / 64)))));
    g.append('g')
      .attr('class', 'axis')
      .attr('transform', `translate(0,${ih})`)
      .call(
        d3
          .axisBottom(x)
          .tickValues(tickVals)
          .tickSizeOuter(0)
          .tickFormat((d) => (spanYears > 3 ? d.getFullYear() : `${MONTHS_SHORT[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`)),
      );
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(fmtAxisCompact).tickSizeOuter(0));

    const line = d3.line().x((d) => x(d.date)).y((d) => y(d.v));
    const dur = animMs(340);
    for (const s of series) {
      const targetVals = hasPartialEnd && s.values.length >= 2 ? s.values.slice(0, -1) : s.values;
      const pMain = g
        .append('path')
        .datum(targetVals)
        .attr('fill', 'none')
        .attr('stroke', ROOM_COLOR[s.key])
        .attr('stroke-width', 2)
        .attr('stroke-linejoin', 'round')
        .attr('d', line);
      if (dur > 0) {
        pMain.attr('opacity', 0).transition().duration(dur).ease(d3.easeCubicOut).attr('opacity', 1);
      }
      if (hasPartialEnd && s.values.length >= 2) {
        const pPart = g
          .append('path')
          .datum(s.values.slice(-2))
          .attr('fill', 'none')
          .attr('stroke', ROOM_COLOR[s.key])
          .attr('stroke-width', 1.8)
          .attr('stroke-dasharray', '4 3')
          .attr('opacity', dur > 0 ? 0 : 0.72)
          .attr('d', line);
        if (dur > 0) {
          pPart.transition().duration(dur).ease(d3.easeCubicOut).attr('opacity', 0.72);
        }
      }
    }

    // Penanda vertikal dan titik berongga untuk bulan parsial terakhir (Sep 2026)
    if (hasPartialEnd) {
      const px = x(months[months.length - 1]);
      g.append('line')
        .attr('x1', px)
        .attr('x2', px)
        .attr('y1', 0)
        .attr('y2', ih)
        .attr('stroke', '#9ca3af')
        .attr('stroke-width', 1)
        .attr('stroke-dasharray', '2 3');
      g.append('text')
        .attr('class', 'lbl-3')
        .attr('x', px - 4)
        .attr('y', -6)
        .attr('text-anchor', 'end')
        .text(`${fmtYm(lastYm)} parsial (${lastDay} hr)`);

      for (const s of series) {
        const p = s.values[s.values.length - 1];
        g.append('circle')
          .attr('cx', x(p.date))
          .attr('cy', y(p.v))
          .attr('r', 3.6)
          .attr('fill', '#fff')
          .attr('stroke', ROOM_COLOR[s.key])
          .attr('stroke-width', 1.8);
      }
    }

    // Label langsung di ujung kanan (dengan spasi anti-tabrakan)
    const ends = spreadLabels(
      series.map((s) => ({ key: s.key, y: y(s.values[s.values.length - 1].v) })),
      17,
      8,
      ih - 2,
    );
    g.selectAll('text.end')
      .data(ends)
      .join('text')
      .attr('class', 'lbl lbl-strong')
      .attr('x', iw + 8)
      .attr('y', (d) => d.y + 4)
      .attr('fill', (d) => ROOM_TEXT[d.key])
      .text((d) => d.key);

    scrubber({
      svg,
      g,
      margin,
      iw,
      ih,
      height,
      n: months.length,
      xAt: (i) => x(months[i]),
      indexFromX: (px) => Math.max(0, Math.min(months.length - 1, Math.round(((x.invert(px) - months[0]) / (months[months.length - 1] - months[0] || 1)) * (months.length - 1)))),
      dots: (i) => series.map((s) => ({ cy: y(s.values[i].v), color: ROOM_COLOR[s.key] })),
      tip: (i) => {
        const isPartial = partial && months[i] && ymOf(months[i]) === lastYm;
        return tipHtml(
          fmtYm(ymOf(months[i])),
          series.map((s) => [s.key, fmtInt(s.values[i].v), ROOM_COLOR[s.key]]),
          isPartial ? `Parsial: data baru sampai tanggal ${lastDay}.` : '',
        );
      },
      label: `Garis waktu ulasan per bulan, ${months.length} bulan. Gunakan tombol panah kiri dan kanan untuk menelusuri bulan.`,
    });

    panel.setUnit(`ulasan baru per bulan, ${yf}–${yt} (proksi aktivitas permintaan tamu)`);
    panel.setNote(noteText());
    panel.setTable({
      caption: 'Ulasan per bulan per tipe kamar',
      columns: [{ key: 'ym', label: 'Bulan' }, ...series.map((s) => ({ key: s.key, label: s.key, numeric: true }))],
      rows: months.map((d, i) => ({ ym: fmtYm(ymOf(d)), ...Object.fromEntries(series.map((s) => [s.key, fmtInt(s.values[i].v)])) })),
    });
  }

  function drawYears(rows, st, yf, yt) {
    const byYM = new Map();
    const byMonth = new Map();
    for (const r of rows) {
      byYM.set(r.ym, (byYM.get(r.ym) || 0) + r.reviews);
      const m = Number(r.ym.slice(5, 7));
      byMonth.set(m, (byMonth.get(m) || 0) + r.reviews);
    }
    const years = d3.range(yf, yt + 1).filter((yr) => [...byYM.keys()].some((k) => k.startsWith(String(yr))));
    const val = (yr, m) => byYM.get(`${yr}-${String(m).padStart(2, '0')}`) || 0;
    const series = years.map((yr) => ({
      year: yr,
      values: d3.range(1, 13).map((m) => ({ m, v: val(yr, m), def: val(yr, m) > 0 })),
    }));

    const latest = years[years.length - 1];
    const peakM = [...byMonth.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || 8;
    panel.setTitle(`Pola musiman ulasan konsisten memuncak pada bulan ${MONTHS_LONG[peakM - 1]} (${yf}–${yt})`);
    panel.setSubtitle(`Perbandingan musiman aktivitas ulasan antartahun (${yf}–${yt})`);
    const lastYearNum = Number(lastYm.slice(0, 4));
    const lastMonthNum = Number(lastYm.slice(5, 7));
    const hasPartialLatest = partial && latest === lastYearNum;
    const inlineCue = hasPartialLatest
      ? `Hanya mencakup listing aktif pada Sep 2026 (bias penyintas). Segmen putus-putus pada ${latest} menandai ${fmtYm(lastYm)} parsial (${lastDay} hr).`
      : 'Hanya mencakup listing yang masih aktif pada Sep 2026 (bias penyintas).';

    const { svg, g, margin, iw, ih, height } = frame(panel.body, 56, inlineCue);
    const x = d3.scalePoint().domain(d3.range(1, 13)).range([0, iw]).padding(0.15);
    const ymax = d3.max(series, (s) => d3.max(s.values, (d) => d.v)) || 1;
    const y = d3.scaleLinear().domain([0, ymax * 1.06]).nice().range([ih, 0]);
    const ramp = d3.scaleLinear().domain([years[0], years[years.length - 1] || years[0] + 1]).range(['#cbd5e1', SERIES_ALT]);

    g.append('g').attr('class', 'gridline').call(d3.axisLeft(y).ticks(5).tickSize(-iw).tickFormat(''));
    g.append('g').attr('class', 'axis').attr('transform', `translate(0,${ih})`).call(d3.axisBottom(x).tickFormat((m) => MONTHS_SHORT[m - 1]).tickSizeOuter(0));
    g.append('g').attr('class', 'axis').call(d3.axisLeft(y).ticks(5).tickFormat(fmtAxisCompact).tickSizeOuter(0));

    const line = d3.line().defined((d) => d.def).x((d) => x(d.m)).y((d) => y(d.v));
    for (const s of series) {
      const isPartialSeries = partial && s.year === lastYearNum;
      const defs = s.values.filter((d) => d.def);
      if (isPartialSeries && defs.length >= 2 && defs[defs.length - 1].m === lastMonthNum) {
        const solidVals = s.values.map((d) => (d.m === lastMonthNum ? { ...d, def: false } : d));
        g.append('path')
          .datum(solidVals)
          .attr('fill', 'none')
          .attr('stroke', ramp(s.year))
          .attr('stroke-width', s.year === latest ? 2.6 : 1.5)
          .attr('stroke-linejoin', 'round')
          .attr('d', line);
        g.append('path')
          .datum(defs.slice(-2))
          .attr('fill', 'none')
          .attr('stroke', ramp(s.year))
          .attr('stroke-width', s.year === latest ? 2.2 : 1.5)
          .attr('stroke-dasharray', '4 3')
          .attr('opacity', 0.78)
          .attr('d', line);
      } else {
        g.append('path')
          .datum(s.values)
          .attr('fill', 'none')
          .attr('stroke', ramp(s.year))
          .attr('stroke-width', s.year === latest ? 2.6 : 1.5)
          .attr('stroke-linejoin', 'round')
          .attr('d', line);
      }
    }

    const labelEvery = years.length > 9 ? 4 : 1;
    const recentCutoff = latest - 2;
    const rightLabels = [];
    const inlineLabels = [];

    series.forEach((s, i) => {
      const defs = s.values.filter((d) => d.def);
      const lastPt = defs[defs.length - 1];
      if (!lastPt) return;
      const shouldShow = s.year >= recentCutoff || i === 0 || i % labelEvery === 0;
      if (!shouldShow) return;
      if (lastPt.m < 12) {
        const tag = partial && s.year === lastYearNum && lastPt.m === lastMonthNum
          ? `${s.year} (parsial ${lastDay} ${MONTHS_SHORT[lastPt.m - 1]})`
          : `${s.year} (s.d. ${MONTHS_SHORT[lastPt.m - 1]})`;
        inlineLabels.push({
          key: tag,
          x: x(lastPt.m) + 6,
          y: y(lastPt.v),
          year: s.year,
        });
      } else {
        rightLabels.push({ key: String(s.year), y: y(lastPt.v), year: s.year });
      }
    });

    const ends = spreadLabels(rightLabels, 15, 8, ih - 2);
    g.selectAll('text.end')
      .data(ends)
      .join('text')
      .attr('class', (d) => `lbl lbl-strong${d.year === latest ? '' : ' lbl-2'}`)
      .attr('x', iw + 8)
      .attr('y', (d) => d.y + 4)
      .attr('fill', (d) => (d.year === latest ? SERIES_ALT : INK_2))
      .text((d) => d.key);

    for (const d of inlineLabels) {
      g.append('circle')
        .attr('cx', d.x - 6)
        .attr('cy', d.y)
        .attr('r', 3.4)
        .attr('fill', '#fff')
        .attr('stroke', d.year === latest ? SERIES_ALT : INK_2)
        .attr('stroke-width', 1.8);
      g.append('text')
        .attr('class', 'lbl lbl-strong')
        .attr('x', Math.min(iw - 4, d.x))
        .attr('y', Math.max(12, d.y - 7))
        .attr('fill', d.year === latest ? SERIES_ALT : INK_2)
        .text(d.key);
    }

    scrubber({
      svg,
      g,
      margin,
      iw,
      ih,
      height,
      n: 12,
      xAt: (i) => x(i + 1),
      indexFromX: (px) => {
        let best = 0;
        let bd = Infinity;
        for (let i = 0; i < 12; i++) {
          const dd = Math.abs(x(i + 1) - px);
          if (dd < bd) {
            bd = dd;
            best = i;
          }
        }
        return best;
      },
      dots: (i) => series.filter((s) => s.values[i].def).map((s) => ({ cy: y(s.values[i].v), color: ramp(s.year) })),
      tip: (i) =>
        tipHtml(
          MONTHS_LONG[i],
          series
            .slice()
            .reverse()
            .filter((s) => s.values[i].def)
            .map((s) => [String(s.year), fmtInt(s.values[i].v), ramp(s.year)]),
          partial && i + 1 === Number(lastYm.slice(5)) ? `${fmtYm(lastYm)} parsial (sampai tanggal ${lastDay}).` : '',
        ),
      label: 'Garis ulasan per bulan kalender, satu garis per tahun. Gunakan tombol panah kiri dan kanan untuk menelusuri bulan.',
    });

    panel.setUnit(`ulasan baru per bulan kalender, ${yf}–${yt}; tipe kamar digabung sesuai filter`);
    panel.setNote(`${noteText()} Garis tahun terbaru dipertebal; tahun lebih lama makin pucat.`);
    panel.setTable({
      caption: 'Ulasan per bulan kalender per tahun',
      columns: [{ key: 'month', label: 'Bulan' }, ...series.map((s) => ({ key: `y${s.year}`, label: String(s.year), numeric: true }))],
      rows: d3.range(12).map((i) => ({
        month: MONTHS_LONG[i],
        ...Object.fromEntries(series.map((s) => [`y${s.year}`, s.values[i].def ? fmtInt(s.values[i].v) : '—'])),
      })),
    });
  }

  return { render };
}

/** Penelusur: pointer dan keyboard (panah, Home, End, Esc) dengan garis bantu dan tooltip. */
function scrubber({ svg, g, margin, iw, ih, n, xAt, indexFromX, dots, tip, label }) {
  const guide = g.append('line').attr('class', 'crosshair').attr('y1', 0).attr('y2', ih).style('display', 'none');
  const dotLayer = g.append('g').attr('pointer-events', 'none');
  const overlay = g.append('rect').attr('width', iw).attr('height', ih).attr('fill', 'transparent').style('cursor', 'crosshair');
  let cur = -1;

  function show(i, anchor) {
    cur = i;
    const px = xAt(i);
    guide.attr('x1', px).attr('x2', px).style('display', null);
    dotLayer
      .selectAll('circle')
      .data(dots(i))
      .join('circle')
      .attr('cx', px)
      .attr('cy', (d) => d.cy)
      .attr('r', 4)
      .attr('fill', (d) => d.color)
      .attr('stroke', '#fff')
      .attr('stroke-width', 1.5);
    showTip(tip(i), anchor || anchorAt(svg.node(), margin.left + px, margin.top + 24));
  }
  function hide() {
    cur = -1;
    guide.style('display', 'none');
    dotLayer.selectAll('circle').remove();
    hideTip();
  }

  overlay
    .on('pointermove', (evt) => {
      const [mx] = d3.pointer(evt, g.node());
      show(indexFromX(mx), evt);
      moveTip(evt);
    })
    .on('pointerleave', hide);

  svg
    .attr('tabindex', 0)
    .attr('role', 'application')
    .attr('aria-label', label)
    .on('focus', () => show(cur < 0 ? n - 1 : cur))
    .on('blur', hide)
    .on('keydown', (e) => {
      const k = e.key;
      if (!['ArrowLeft', 'ArrowRight', 'Home', 'End', 'Escape'].includes(k)) return;
      e.preventDefault();
      if (k === 'Escape') return hide();
      let i = cur < 0 ? n - 1 : cur;
      if (k === 'ArrowLeft') i = Math.max(0, i - 1);
      if (k === 'ArrowRight') i = Math.min(n - 1, i + 1);
      if (k === 'Home') i = 0;
      if (k === 'End') i = n - 1;
      show(i);
    });
}
