import { esc, hideTip, showTip, tipHtml } from './tooltip.js';

const FILTER_NAME = {
  roomType: 'tipe kamar',
  hostSegment: 'segmen host',
  neighbourhood: 'wilayah',
  year: 'tahun',
};

const INFO_SVG = `<svg width="13" height="13" viewBox="0 0 16 16" fill="none" aria-hidden="true"><circle cx="8" cy="8" r="6.5" stroke="currentColor" stroke-width="1.3"/><path d="M8 7.2v4.2M8 4.8h.01" stroke="currentColor" stroke-width="1.5" stroke-linecap="round"/></svg>`;

function stripTags(html) {
  return String(html || '').replace(/<[^>]*>/g, '').trim();
}

/**
 * Kerangka panel dengan Progressive Disclosure:
 * - Judul ringkas + ikon info (i) + tautan "Lihat data" sejajar di kanan atas.
 * - Satuan, detail cakupan filter, dan catatan metodologi tersedia di popover (i).
 * - Di bawah grafik hanya 1 baris tipis sumber wajib Inside Airbnb (+ tag singkat bila mengabaikan filter).
 */
export function createPanel(root, { id, title, unit = '', controlsHtml = '', note = '', source = '' }) {
  root.classList.add('panel');
  root.setAttribute('aria-labelledby', `${id}-title`);
  const tableId = `${id}-table`;
  const controlsBlock = controlsHtml ? `<div class="panel-controls">${controlsHtml}</div>` : '';
  root.innerHTML = `
    <header class="panel-head">
      <div class="panel-top">
        <h2 class="panel-title" id="${id}-title">${esc(title)}</h2>
        <div class="panel-actions">
          <button type="button" class="kpi-info" data-role="info" aria-label="Catatan & cakupan filter ${esc(title)}">${INFO_SVG}</button>
          <button type="button" class="btn-link" data-role="toggle-table" aria-expanded="false" aria-controls="${tableId}">Lihat data</button>
        </div>
      </div>
      ${controlsBlock}
    </header>
    <div class="panel-body" data-role="body"></div>
    <div class="panel-table" id="${tableId}" data-role="table" hidden></div>
    <footer class="panel-foot" data-role="foot" hidden>
      <span class="panel-ignore" data-role="ignore"></span>
    </footer>
  `;

  const q = (role) => root.querySelector(`[data-role="${role}"]`);
  const body = q('body');
  const tableEl = q('table');
  const toggle = q('toggle-table');
  const infoBtn = q('info');
  const footEl = q('foot');
  const ignoreEl = q('ignore');

  let tableSpec = null;
  let tableOpen = false;
  let metaInfo = { title, unit, note: stripTags(note), follows: [], ignores: [], extra: '' };

  function exportCsv() {
    if (!tableSpec || !tableSpec.rows.length) return;
    const { columns, rows } = tableSpec;
    const csvCell = (val) => {
      const s = String(val ?? '');
      return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const lines = [
      columns.map((c) => csvCell(c.label)).join(','),
      ...rows.map((r) => columns.map((c) => csvCell(r[c.key] ?? '')).join(',')),
    ];
    const blob = new Blob([`\uFEFF${lines.join('\r\n')}`], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${id}-toronto-sep-2026.csv`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function paintTable() {
    if (!tableOpen) return;
    if (!tableSpec || !tableSpec.rows.length) {
      tableEl.innerHTML = '<p class="table-empty">Tidak ada baris data pada filter aktif.</p>';
      return;
    }
    const { caption, columns, rows } = tableSpec;
    const head = columns.map((c) => `<th scope="col"${c.numeric ? ' class="num"' : ''}>${esc(c.label)}</th>`).join('');
    const bodyRows = rows
      .map(
        (r) =>
          `<tr>${columns
            .map((c) => `<td${c.numeric ? ' class="num"' : ''}>${esc(r[c.key] ?? '—')}</td>`)
            .join('')}</tr>`,
      )
      .join('');
    tableEl.innerHTML = `
      <div class="table-toolbar">
        <span class="table-caption">${esc(caption)} (${rows.length} baris)</span>
        <button type="button" class="btn-link" data-role="download-csv">Unduh CSV</button>
      </div>
      <div class="table-scroll">
        <table class="data-table"><caption class="sr-only">${esc(caption)}</caption><thead><tr>${head}</tr></thead><tbody>${bodyRows}</tbody></table>
      </div>
    `;
    const csvBtn = tableEl.querySelector('[data-role="download-csv"]');
    if (csvBtn) csvBtn.addEventListener('click', exportCsv);
  }

  function showInfo() {
    const rows = [];
    if (metaInfo.unit) rows.push(['Satuan', metaInfo.unit]);
    if (metaInfo.follows.length) rows.push(['Mengikuti filter', metaInfo.follows.map((k) => FILTER_NAME[k]).join(', ')]);
    if (metaInfo.ignores.includes('neighbourhood')) {
      rows.push(['Cakupan wilayah', 'Seluruh Toronto (data panel ini tidak dipecah per wilayah)']);
    }
    const footNote = [metaInfo.note, metaInfo.extra].filter(Boolean).join(' ');
    showTip(tipHtml(metaInfo.title, rows, footNote), infoBtn);
  }

  infoBtn.addEventListener('mouseenter', showInfo);
  infoBtn.addEventListener('focus', showInfo);
  infoBtn.addEventListener('mouseleave', hideTip);
  infoBtn.addEventListener('blur', hideTip);

  toggle.addEventListener('click', () => {
    tableOpen = !tableOpen;
    toggle.setAttribute('aria-expanded', String(tableOpen));
    toggle.textContent = tableOpen ? 'Tutup data' : 'Lihat data';
    tableEl.hidden = !tableOpen;
    paintTable();
  });

  return {
    root,
    body,
    setUnit: (t) => {
      metaInfo.unit = t || '';
    },
    setTitle: (t) => {
      metaInfo.title = t;
      root.querySelector('.panel-title').textContent = t;
    },
    setScope: ({ follows = [], ignores = [], extra = '' }) => {
      metaInfo.follows = follows;
      metaInfo.ignores = ignores;
      metaInfo.extra = extra;
      ignoreEl.textContent = '';
      footEl.hidden = true;
    },
    syncScope: (st) => {
      const nbActive = st && st.neighbourhood && st.neighbourhood !== 'ALL';
      if (metaInfo.ignores.includes('neighbourhood') && nbActive) {
        ignoreEl.textContent = 'Menampilkan seluruh Toronto (data panel ini tidak dipecah per wilayah).';
        footEl.hidden = false;
      } else {
        ignoreEl.textContent = '';
        footEl.hidden = true;
      }
    },
    setNote: (html) => {
      metaInfo.note = stripTags(html);
    },
    setTable: (spec) => {
      tableSpec = spec;
      paintTable();
    },
    message: (text, onReset) => {
      body.innerHTML = `<div class="empty" role="status"><p>${esc(text)}</p>${
        onReset ? '<button type="button" class="btn" data-act="reset">Reset filter</button>' : ''
      }</div>`;
      const btn = body.querySelector('[data-act="reset"]');
      if (btn && onReset) btn.addEventListener('click', onReset);
      tableSpec = null;
      paintTable();
    },
  };
}
