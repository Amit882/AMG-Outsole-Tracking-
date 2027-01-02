/* Material Receipt Tracker - core logic (no UI, no Firebase).
   Works in the browser (window.Core) and in Node (require). */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Core = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  /* ---------- sizes / items ---------- */
  const SIZES = [];
  for (let n = 5; n <= 16; n++) { SIZES.push(String(n)); if (n < 16) SIZES.push(n + 'H'); }
  const ITEMS = ['IMEVA', 'Rubber', 'Insocks'];
  const DEFAULT_ITEMS = ['IMEVA', 'Rubber'];
  const ITEM_LABEL = { IMEVA: 'Midsole (IMEVA)', Rubber: 'Outsole (Rubber)', Insocks: 'Insocks' };
  function itemFromWord(w) {
    const t = String(w || '').trim().toLowerCase().replace(/[^a-z]/g, '');
    if (t === 'midsole' || t === 'imeva') return 'IMEVA';
    if (t === 'rubber' || t === 'outsole') return 'Rubber';
    if (t === 'insocks' || t === 'insock') return 'Insocks';
    return null;
  }

  function sizeKey(v) {
    if (typeof v === 'number') {
      if (Number.isInteger(v)) return SIZES.includes(String(v)) ? String(v) : null;
      if ((v * 2) % 2 === 1) { const k = Math.floor(v) + 'H'; return SIZES.includes(k) ? k : null; }
      return null;
    }
    if (typeof v === 'string') {
      const t = v.trim().toUpperCase();
      if (/^\d+H$/.test(t)) return SIZES.includes(t) ? t : null;
      if (/^\d+(\.5)?$/.test(t)) return sizeKey(Number(t));
    }
    return null;
  }

  /* ---------- small helpers ---------- */
  const norm = s => String(s == null ? '' : s).toLowerCase().replace(/[\s_\-.:]+/g, '');
  const str = v => (v == null ? '' : String(v).trim());
  const iso = (y, m, d) => y + '-' + String(m).padStart(2, '0') + '-' + String(d).padStart(2, '0');
  const normChallan = s => String(s == null ? '' : s).replace(/[^A-Za-z0-9]/g, '').toUpperCase();
  const colorKey = s => String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
  const sumMap = m => Object.values(m || {}).reduce((a, b) => a + (b || 0), 0);

  function parseDate(cell, XLSX) {
    if (cell == null) return null;
    let v = cell && typeof cell === 'object' && 'v' in cell ? cell.v : cell;
    const t = cell && typeof cell === 'object' ? cell.t : null;
    if (v instanceof Date) return iso(v.getFullYear(), v.getMonth() + 1, v.getDate());
    if (typeof v === 'number' && v > 20000 && v < 80000 && XLSX) {
      const p = XLSX.SSF.parse_date_code(v);
      if (p) return iso(p.y, p.m, p.d);
    }
    if (typeof v === 'string' || t === 's') {
      const s = String(v).trim();
      let m = s.match(/^(\d{4})[-\/.](\d{1,2})[-\/.](\d{1,2})/);
      if (m) return iso(+m[1], +m[2], +m[3]);
      m = s.match(/^(\d{1,2})[-\/.](\d{1,2})[-\/.](\d{2,4})$/);
      if (m) { let y = +m[3]; if (y < 100) y += 2000; return iso(y, +m[2], +m[1]); }
    }
    return null;
  }

  function cellAt(ws, r, c, XLSX) { return ws[XLSX.utils.encode_cell({ r, c })]; }
  function numCell(cell) {
    if (!cell) return 0;
    if (typeof cell.v === 'number') return cell.v;
    if (typeof cell.v === 'string' && /^-?\d+(\.\d+)?$/.test(cell.v.trim())) return Number(cell.v.trim());
    return 0;
  }
  function sheetRange(ws, XLSX) { return ws['!ref'] ? XLSX.utils.decode_range(ws['!ref']) : null; }
  const cellStr = (ws, r, c, XLSX) => { const x = cellAt(ws, r, c, XLSX); return x ? str(x.v) : ''; };

  /* ---------- 1) order template (with Color) ---------- */
  async function buildTemplate(ExcelJS) {
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet('Orders', { views: [{ state: 'frozen', xSplit: 5, ySplit: 1 }] });
    const head = ['Article No', 'Order No', 'Shoe Order Qty', 'Ex-Factory', 'Color'].concat(SIZES);
    ws.addRow(head);
    ws.getRow(1).eachCell(c => {
      c.font = { bold: true, color: { argb: 'FFFFFFFF' } };
      c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } };
      c.alignment = { horizontal: 'center' };
      c.border = { bottom: { style: 'thin' } };
    });
    [14, 14, 16, 14, 12].forEach((w, i) => (ws.getColumn(i + 1).width = w));
    for (let i = 6; i <= head.length; i++) ws.getColumn(i).width = 6.5;
    ws.getColumn(2).numFmt = '@'; ws.getColumn(1).numFmt = '@'; ws.getColumn(5).numFmt = '@';
    ws.getColumn(4).numFmt = 'dd-mmm-yyyy';
    const ex = wb.addWorksheet('Example');
    ex.addRow(head);
    ex.addRow(['200454', '7833085', 15000, new Date(Date.UTC(2026, 11, 15)), ''].concat(SIZES.map(s => ({ '7': 386, '8': 1169, '9': 1849, '10': 2204 }[s] || null))));
    ex.addRow(['200112', '7840001', 4000, new Date(Date.UTC(2026, 11, 30)), 'Coyote'].concat(SIZES.map(s => ({ '8': 800, '9': 1200, '10': 2000 }[s] || null))));
    ex.getRow(1).font = { bold: true };
    ex.getColumn(4).numFmt = 'dd-mmm-yyyy'; ex.getColumn(4).width = 14;
    ex.addRow([]);
    ex.addRow(['Note: size wise qty ja dibe, ota-i sorasori Order Qty hishebe boshbe (kono % add hobe na). Half size = 7H, 8H ... Shoe Order Qty faka rakhle size qty er total dhora hobe. Color: shudhu jei article e ekadhik color ache (jemon 200112 Camel / Coyote) sheikhane likho, onno article e faka rakho.']);
    return wb;
  }

  function parseTemplateWorkbook(XLSX, wb) {
    const name = wb.SheetNames.find(n => norm(n) === 'orders') || wb.SheetNames[0];
    const ws = wb.Sheets[name], rg = sheetRange(ws, XLSX);
    if (!rg) throw new Error('Template khali.');
    let hr = -1; const col = { sizes: {} };
    for (let r = 0; r <= Math.min(rg.e.r, 10) && hr < 0; r++) {
      let hasA = false, hasO = false;
      for (let c = 0; c <= rg.e.c; c++) {
        const n = norm(cellAt(ws, r, c, XLSX) && cellAt(ws, r, c, XLSX).v);
        if (n.startsWith('article')) hasA = true;
        if (n.startsWith('orderno') || n === 'po' || n === 'pono') hasO = true;
      }
      if (hasA && hasO) hr = r;
    }
    if (hr < 0) throw new Error('Header paoa jay nai. "Article No" ar "Order No" column lagbe.');
    for (let c = 0; c <= rg.e.c; c++) {
      const h = cellAt(ws, hr, c, XLSX); if (!h) continue;
      const n = norm(h.v);
      if (n.startsWith('article')) col.article = c;
      else if (n.startsWith('orderno') || n === 'po' || n === 'pono') col.order = c;
      else if (n.includes('shoe') && n.includes('qty') || n === 'qty' || n === 'orderqty') col.shoe = c;
      else if (n.includes('exfactory') || n === 'exfty' || n === 'shipmentdate') col.ex = c;
      else if (n.startsWith('colo')) col.color = c;
      else { const k = sizeKey(h.v); if (k) col.sizes[c] = k; }
    }
    if (col.ex == null) throw new Error('"Ex-Factory" column paoa jay nai.');
    const rows = [], errors = [];
    for (let r = hr + 1; r <= rg.e.r; r++) {
      const art = cellStr(ws, r, col.article, XLSX).toUpperCase();
      const ord = cellStr(ws, r, col.order, XLSX);
      const color = col.color != null ? cellStr(ws, r, col.color, XLSX) : '';
      const sizes = {};
      for (const c in col.sizes) { const q = numCell(cellAt(ws, r, +c, XLSX)); if (q > 0) sizes[col.sizes[c]] = q; }
      if (!art && !ord && !Object.keys(sizes).length) continue;
      const first = cellAt(ws, r, 0, XLSX);
      if (first && typeof first.v === 'string' && /^note/i.test(first.v.trim())) continue;
      const ex = parseDate(cellAt(ws, r, col.ex, XLSX), XLSX);
      const problems = [];
      if (!art) problems.push('Article No nai');
      if (!ord) problems.push('Order No nai');
      if (!ex) problems.push('Ex-Factory date bujha jay nai');
      if (!Object.keys(sizes).length) problems.push('Size wise qty nai');
      const total = sumMap(sizes);
      const shoe = col.shoe != null ? numCell(cellAt(ws, r, col.shoe, XLSX)) : 0;
      const row = { row: r + 1, article: art, orderNo: ord, exFactory: ex, color, sizes, shoeQty: shoe > 0 ? shoe : total };
      if (problems.length) errors.push({ row: r + 1, problems, article: art, orderNo: ord });
      else rows.push(row);
    }
    return { sheet: name, rows, errors };
  }

  /* what each template row needs: new / ask (same Order No + same Ex-Factory + same color) */
  function planNewOrders(rows, existing) {
    return rows.map(r => {
      const same = existing.filter(o => o.orderNo === r.orderNo && o.article === r.article);
      const sameDate = same.filter(o => o.exFactory === r.exFactory && colorKey(o.color) === colorKey(r.color));
      return { row: r, sameOrderNo: same, clash: sameDate, needsAsk: sameDate.length > 0, decision: sameDate.length ? null : 'new' };
    });
  }

  /* ---------- 2) baseline workbook ----------
     pairs of rows per item:  "Receive Balance" (what is still to be received for THAT shipment)
                              "WH Stock"        (warehouse stock, size wise)
     Remarks (on the Receive Balance row) = last challan that is already included (cutoff). */
  function parseBaselineWorkbook(XLSX, wb) {
    const warnings = [];
    let name = null, hr = -1, col = null;
    for (const n of wb.SheetNames) {
      const ws = wb.Sheets[n], rg = sheetRange(ws, XLSX); if (!rg) continue;
      for (let r = 0; r <= Math.min(rg.e.r, 5); r++) {
        const c = { sizes: {} };
        for (let k = 0; k <= rg.e.c; k++) {
          const h = cellAt(ws, r, k, XLSX); if (!h) continue;
          const t = norm(h.v);
          if (t.startsWith('article')) c.article = k;
          else if (t.includes('exfactory')) c.ex = k;
          else if (t.startsWith('colo')) c.color = k;
          else if (t === 'row') c.row = k;
          else if (t === 'type' || t === 'item') c.type = k;
          else if (t === 'remarks') c.rem = k;
          else { const s = sizeKey(h.v); if (s && k >= 5) c.sizes[k] = s; }
        }
        if (c.article != null && c.row != null && Object.keys(c.sizes).length > 5) { name = n; hr = r; col = c; break; }
      }
      if (name) break;
    }
    if (!name) throw new Error('Baseline file e header paoa jay nai. Article No., Row (Receive Balance / WH Stock), Type, size column ar Remarks lagbe.');
    const ws = wb.Sheets[name], rg = sheetRange(ws, XLSX);
    const readSizes = r => { const o = {}; for (const c in col.sizes) { const q = numCell(cellAt(ws, r, +c, XLSX)); if (q > 0) o[col.sizes[c]] = q; } return o; };
    const docs = [];
    let blk = null, pend = null;
    const flush = () => {
      if (!pend) return;
      if (pend.item) docs.push({ article: blk.article, color: blk.color, exFactory: blk.exFactory, item: pend.item, balance: pend.balance || {}, stock: pend.stock || {}, cutoff: pend.cutoff || '', cutoffNorm: normChallan(pend.cutoff), row: pend.row });
      else warnings.push('Row ' + pend.row + ': Type (Midsole/Rubber/Outsole/Insocks) bujha jay nai, skip.');
      pend = null;
    };
    for (let r = hr + 1; r <= rg.e.r; r++) {
      const art = cellStr(ws, r, col.article, XLSX);
      if (art) {
        flush();
        blk = { article: art.toUpperCase(), exFactory: col.ex != null ? parseDate(cellAt(ws, r, col.ex, XLSX), XLSX) : null, color: col.color != null ? cellStr(ws, r, col.color, XLSX) : '' };
      }
      if (!blk) continue;
      const lab = norm(cellStr(ws, r, col.row, XLSX));
      const tp = col.type != null ? itemFromWord(cellStr(ws, r, col.type, XLSX)) : null;
      if (lab === 'receivebalance' || lab === 'balance' || lab === 'receivebal') {
        flush();
        pend = { item: tp, balance: readSizes(r), stock: {}, row: r + 1, cutoff: col.rem != null ? cellStr(ws, r, col.rem, XLSX) : '' };
      } else if (lab === 'whstock' || lab === 'stock') {
        if (!pend) pend = { item: null, balance: {}, stock: {}, row: r + 1, cutoff: '' };
        pend.stock = readSizes(r);
        if (tp) pend.item = tp;
        flush();
      }
    }
    flush();
    if (!blk) warnings.push('Kono article block paoa jay nai.');
    docs.forEach(d => {
      if (!d.exFactory) warnings.push('Article ' + d.article + ' (' + d.item + '): Ex-Factory date nai, tai shudhu Stock hishebe dhora hobe (kono shipment e Receive Balance boshbe na).');
      if (!d.cutoffNorm) warnings.push('Article ' + d.article + ' (' + d.item + '): Remarks e cutoff challan no nai, tai ei item er sob notun challan count hobe.');
    });
    return { sheet: name, docs, warnings };
  }

  /* baseline doc id is stable (so a re-upload keeps allocations of the opening stock) */
  const baseKey = d => [d.article, colorKey(d.color), d.item, d.exFactory || '-'].join('|');
  function baseArticleItems(base) {
    const m = {};
    (base || []).forEach(d => { (m[d.article] = m[d.article] || []); if (!m[d.article].includes(d.item)) m[d.article].push(d.item); });
    return m;
  }
  /* opening stock behaves like a challan line (so it can be allocated to an order from the Allocate tab) */
  function openingEntries(base) {
    return (base || []).filter(d => sumMap(d.stock) > 0).map(d => ({
      id: 'open|' + baseKey(d), opening: true, active: true, item: d.item, articles: [d.article], color: d.color || '',
      sheet: 'Baseline WH Stock', challanNo: 'Opening stock', adate: d.baseDate || '0000-00-00',
      inv: Object.assign({}, d.stock), good: Object.assign({}, d.stock), po: '', ctn: '', remark: '', row: 0, addedAt: 0, autoOrders: []
    }));
  }

  /* colour is only checked where an article+item really has more than one colour (e.g. 200112 Outsole Camel / Coyote) */
  function multiColors(entries, base) {
    const m = {};
    const add = (a, it, c) => { const k = a + '|' + it; (m[k] = m[k] || new Set()); if (colorKey(c)) m[k].add(colorKey(c)); };
    (entries || []).forEach(e => (e.articles || []).forEach(a => add(a, e.item, e.color)));
    (base || []).forEach(d => add(d.article, d.item, d.color));
    const out = new Set(); for (const k in m) if (m[k].size > 1) out.add(k);
    return out;
  }
  function orderFits(o, entry, multi) {
    if (!(entry.articles || []).includes(o.article)) return false;
    if (!multi || !multi.has(o.article + '|' + entry.item)) return true;
    return colorKey(o.color) === colorKey(entry.color);
  }

  /* Opening received per shipment:  Order Qty (all orders of the shipment: article + Ex-Factory (+colour))
     minus Receive Balance, size wise, filled to the orders in the order they were added.             */
  function openingMap(orders, base) {
    const byOrder = {}, checks = [];
    const sortedO = orders.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0));
    (base || []).forEach(d => {
      const chk = { base: d, orders: [], orderQty: 0, balance: sumMap(d.balance), opening: 0, over: [], note: '' };
      checks.push(chk);
      if (!d.exFactory) { chk.note = 'noship'; return; }
      const m = sortedO.filter(o => o.article === d.article && o.exFactory === d.exFactory && (!colorKey(d.color) || !colorKey(o.color) || colorKey(d.color) === colorKey(o.color)));
      chk.orders = m;
      if (!m.length) { chk.note = 'noorder'; return; }
      const rem = {};
      SIZES.forEach(s => {
        const need = m.reduce((t, o) => t + (o.sizes[s] || 0), 0), bal = d.balance[s] || 0;
        chk.orderQty += need;
        if (bal > need) chk.over.push({ size: s, balance: bal, order: need });
        rem[s] = Math.max(0, need - bal);
      });
      m.forEach(o => {
        const ph = {};
        SIZES.forEach(s => { const t = Math.min(o.sizes[s] || 0, rem[s] || 0); if (t > 0) { ph[s] = t; rem[s] -= t; } });
        if (!sumMap(ph)) return;
        const slot = ((byOrder[o.id] = byOrder[o.id] || {})[d.item] = byOrder[o.id][d.item] || { ph: {} });
        for (const s in ph) slot.ph[s] = (slot.ph[s] || 0) + ph[s];
        chk.opening += sumMap(ph);
      });
    });
    return { byOrder, checks };
  }

  /* ---------- 3) receive report ---------- */
  function classifySheet(name) {
    const m = String(name).trim().match(/^(midsole|rubber|outsole|insocks)\b/i);
    if (!m) return null;
    const item = itemFromWord(m[1]);
    const articles = []; let lastEnd = -1;
    const re = /(?<![\dA-Za-z])(\d{5,6})(W?)(?![\dA-Za-z])/gi;
    let x; while ((x = re.exec(name))) { articles.push(x[1] + x[2].toUpperCase()); lastEnd = x.index + x[0].length; }
    if (!articles.length) return null;
    const color = String(name).slice(lastEnd).replace(/^[\s\-&,]+/, '').trim();
    return { item, articles: [...new Set(articles)], color };
  }

  function challanMatches(challanNo, cutoffNorm) {
    if (!cutoffNorm) return false;
    if (normChallan(challanNo) === cutoffNorm) return true;
    return String(challanNo).split(/[&,\/]/).some(p => normChallan(p) === cutoffNorm);
  }

  /* opts: from/to (A.Date), base (baseline docs), countAll {sheetName:true} = ignore cutoff for that sheet */
  function parseReceiveWorkbook(XLSX, wb, opts) {
    opts = opts || {};
    const from = opts.from || '0000-00-00', to = opts.to || '9999-99-99';
    const base = opts.base || [], countAll = opts.countAll || {};
    const lines = [], sheets = [], warnings = [], articleItems = {}, sheetInfo = [];
    wb.SheetNames.forEach(name => {
      const cls = classifySheet(name);
      if (!cls) return;
      const ws = wb.Sheets[name], rg = sheetRange(ws, XLSX);
      cls.articles.forEach(a => { (articleItems[a] = articleItems[a] || new Set()).add(cls.item); });
      sheets.push({ name, item: cls.item, articles: cls.articles, color: cls.color });
      if (!rg) return;
      let hr = -1;
      for (let r = 0; r <= Math.min(rg.e.r, 5); r++) {
        const c0 = cellAt(ws, r, 0, XLSX);
        if (c0 && norm(c0.v) === 'adate') { hr = r; break; }
      }
      if (hr < 0) { warnings.push(name + ': header (A.Date) paoa jay nai, sheet skip.'); return; }
      const sizeCols = {}; let ctnCol = null, poCol = null, remCol = null;
      for (let c = 4; c <= rg.e.c; c++) {
        const h = cellAt(ws, hr, c, XLSX); if (!h) continue;
        const k = sizeKey(h.v);
        if (k && typeof h.v === 'number') sizeCols[c] = k;
        const n = norm(h.v);
        if (n === 'ctn') ctnCol = c; else if (n === 'pono') poCol = c; else if (n === 'remarks') remCol = c;
      }
      const heads = [];
      for (let r = hr + 1; r <= rg.e.r; r++) {
        const d = cellAt(ws, r, 3, XLSX);
        if (d && norm(d.v).startsWith('totalinvoiceqty')) heads.push(r);
      }
      const all = [];
      heads.forEach((r, i) => {
        const end = i + 1 < heads.length ? heads[i + 1] - 1 : rg.e.r;
        const adate = parseDate(cellAt(ws, r, 0, XLSX), XLSX);
        const rdate = parseDate(cellAt(ws, r, 1, XLSX), XLSX);
        const challanNo = str(cellAt(ws, r, 2, XLSX) && cellAt(ws, r, 2, XLSX).v);
        if (!adate) { warnings.push(name + ' row ' + (r + 1) + ': A.Date bujha jay nai (challan ' + (challanNo || '?') + '), skip.'); return; }
        const read = row => { const o = {}; for (const c in sizeCols) { const q = numCell(cellAt(ws, row, +c, XLSX)); if (q > 0) o[sizeCols[c]] = (o[sizeCols[c]] || 0) + q; } return o; };
        const add = (a, b) => { const o = Object.assign({}, a); for (const k in b) o[k] = (o[k] || 0) + b[k]; return o; };
        const inv = read(r);
        let goodRows = [], goodVariants = [];
        for (let rr = r + 1; rr <= end; rr++) {
          const lab = norm(cellAt(ws, rr, 3, XLSX) && cellAt(ws, rr, 3, XLSX).v);
          if (lab === 'totalreceived(good)') goodRows.push(rr);
          else if (lab.startsWith('totalreceived(good)')) goodVariants.push(rr);
        }
        let good = {};
        (goodRows.length ? goodRows : goodVariants).forEach(rr => { good = add(good, read(rr)); });
        const get = (col) => col == null ? '' : str(cellAt(ws, r, col, XLSX) && cellAt(ws, r, col, XLSX).v);
        const remark = get(remCol);
        const flags = [];
        if (!Object.keys(inv).length && Object.keys(good).length) flags.push('Invoice qty 0, kintu received ache');
        if (/&/.test(challanNo) || /\band\b/i.test(challanNo)) flags.push('Ek cell e ekadhik challan no');
        if (/found|replacement|replace|return/i.test(remark)) flags.push('Remarks: ' + remark.replace(/\s+/g, ' ').slice(0, 60));
        if (!challanNo) flags.push('Challan no faka');
        all.push({
          sheet: name, item: cls.item, articles: cls.articles, color: cls.color, challanNo, adate, rdate, inv, good,
          ctn: get(ctnCol), po: get(poCol), remark, row: r + 1, flags
        });
      });
      // cutoff (baseline): everything up to and including the cutoff challan (by row order in the sheet) is already counted
      const cands = base.filter(d => d.item === cls.item && cls.articles.includes(d.article) && d.cutoffNorm &&
        (!colorKey(d.color) || !colorKey(cls.color) || colorKey(d.color) === colorKey(cls.color)));
      const anyBase = base.some(d => d.item === cls.item && cls.articles.includes(d.article));
      const artBase = base.some(d => cls.articles.includes(d.article));
      const info = { sheet: name, item: cls.item, articles: cls.articles, color: cls.color, total: all.length, status: 'nobase', cutoffNo: '', cutoffRow: null, skipped: 0, kept: 0, counted: false };
      const itemListed = cls.articles.some(a => { const f = fixedItems(a); return f && f.includes(cls.item); });
      const notUsed = cls.articles.length && cls.articles.every(a => { const f = fixedItems(a); return f && !f.includes(cls.item); });
      let cutIdx = -1;
      if (notUsed) { info.status = 'notuse'; cutIdx = all.length - 1; }
      else if (cands.length) {
        info.cutoffNo = [...new Set(cands.map(d => d.cutoff))].join(' / ');
        cands.forEach(d => { for (let i = all.length - 1; i >= 0; i--) if (challanMatches(all[i].challanNo, d.cutoffNorm)) { cutIdx = Math.max(cutIdx, i); break; } });
        if (cutIdx >= 0) { info.status = 'cut'; info.cutoffRow = all[cutIdx].row; }
        else { info.status = 'notfound'; if (!countAll[name]) cutIdx = all.length - 1; else info.counted = true; }
      } else if (anyBase) { info.status = 'nocutoff'; }
      else if (artBase && !itemListed) { info.status = 'noitem'; if (!countAll[name]) cutIdx = all.length - 1; else info.counted = true; }
      info.skipped = cutIdx + 1;
      all.forEach((l, i) => {
        if (i <= cutIdx) return;
        if (l.adate < from || l.adate > to) return;
        info.kept++; lines.push(l);
      });
      sheetInfo.push(info);
    });
    const ai = {}; for (const a in articleItems) ai[a] = [...articleItems[a]];
    return { lines, sheets, warnings, articleItems: ai, sheetInfo };
  }


  /* challans already saved BEFORE a baseline was set: those at/before the cutoff challan (by sheet row) are already inside the baseline */
  function staleEntries(entries, base) {
    const out = [];
    const bySheet = {};
    (entries || []).filter(e => !e.opening).forEach(e => { (bySheet[e.sheet] = bySheet[e.sheet] || []).push(e); });
    for (const sh in bySheet) {
      const cls = classifySheet(sh); if (!cls) continue;
      const cands = (base || []).filter(d => d.item === cls.item && cls.articles.includes(d.article) && d.cutoffNorm &&
        (!colorKey(d.color) || !colorKey(cls.color) || colorKey(d.color) === colorKey(cls.color)));
      let cut = -1;
      cands.forEach(d => bySheet[sh].forEach(e => { if (challanMatches(e.challanNo, d.cutoffNorm)) cut = Math.max(cut, e.row || 0); }));
      if (cut >= 0) bySheet[sh].forEach(e => { if ((e.row || 0) <= cut) out.push(e); });
    }
    return out;
  }

  const sigOf = l => ['inv', 'good'].map(k => SIZES.map(s => (l[k] && l[k][s]) || 0).join(',')).join('|');
  const keyOf = l => [l.sheet, l.challanNo, l.adate].join('|');

  /* exact same (key + qty) -> duplicate (skip); same key, different qty -> conflict (ask); else new */
  function reconcile(fileLines, dbEntries) {
    const pool = {};
    dbEntries.filter(e => !e.opening).forEach(e => { (pool[keyOf(e)] = pool[keyOf(e)] || []).push({ e, used: false }); });
    const res = { fresh: [], dup: [], conflicts: [], poUpdates: [] };
    const pending = [];
    fileLines.forEach(l => {
      const list = pool[keyOf(l)] || [];
      const hit = list.find(x => !x.used && sigOf(x.e) === sigOf(l));
      if (hit) {
        hit.used = true; res.dup.push(l);
        if (String(hit.e.po || '').trim() !== String(l.po || '').trim()) res.poUpdates.push({ existing: hit.e, po: l.po || '' });
      } else pending.push(l);
    });
    pending.forEach(l => {
      const list = pool[keyOf(l)] || [];
      const other = list.find(x => !x.used);
      if (other) { other.used = true; res.conflicts.push({ line: l, existing: other.e }); }
      else res.fresh.push(l);
    });
    return res;
  }

  /* ---------- 4) automatic allocation (stateless: recomputed every time) ----------
     Calculation follows PHYSICAL (Received Good). Challan qty is information only.
       Phase 1: every challan line that has PO no(s) -> the order(s) with that PO (up to the order's open balance).
       Phase 2: whatever is left (no-PO lines + PO excess) -> open orders of the same article, FIFO by Ex-Factory.
     Because phase 1 runs for ALL PO lines before phase 2, a later PO challan still gets its own PO order first.
     A closed order only takes lines that were added before it was closed.  Leftover = WH stock. */
  const poTokens = v => String(v == null ? '' : v).match(/\d{6,8}/g) || [];
  const fifoSort = orders => orders.slice().sort((a, b) =>
    (a.exFactory || '9999-99-99').localeCompare(b.exFactory || '9999-99-99') || (a.seq || 0) - (b.seq || 0));

  function emptyAlloc(orders) {
    const res = {};
    orders.forEach(o => { res[o.id] = {}; ITEMS.forEach(it => { res[o.id][it] = { ch: {}, ph: {}, refs: [], parts: [], adj: { ch: {}, ph: {} } }; }); });
    return res;
  }
  /* opts: { opening, multi, base, stockAuto, itemsOf(order)->[items] } */
  function autoAllocate(orders, entries, opts) {
    opts = opts || {};
    const opening = opts.opening, multi = opts.multi || multiColors(entries, opts.base);
    const res = emptyAlloc(orders);
    if (opening) for (const oid in opening.byOrder) {
      if (!res[oid]) continue;
      for (const it in opening.byOrder[oid]) {
        const slot = res[oid][it], ph = opening.byOrder[oid][it].ph;
        slot.parts.push({ eid: 'opening', opening: true, challanNo: 'Opening (baseline)', adate: '', ch: Object.assign({}, ph), ph: Object.assign({}, ph) });
        for (const s in ph) { slot.ph[s] = (slot.ph[s] || 0) + ph[s]; slot.ch[s] = (slot.ch[s] || 0) + ph[s]; }
        slot.refs.push('Baseline');
      }
    }
    const live = entries.filter(e => e.active !== false);
    const rem = {};
    live.forEach(e => { rem[e.id] = { ph: Object.assign({}, e.good || {}), ch: Object.assign({}, e.inv || {}), used: {} }; });
    const itemsOf = opts.itemsOf || (() => ITEMS);
    const accepts = (o, e) => {
      if (!orderFits(o, e, multi) || !itemsOf(o).includes(e.item)) return false;
      if (o.closed && o.closedAt && (e.addedAt || 0) > o.closedAt) return false;
      if (o.closed && !o.closedAt) return false;
      return true;
    };
    const byDate = (a, b) => String(a.adate || '').localeCompare(String(b.adate || '')) || (a.addedAt || 0) - (b.addedAt || 0) || String(a.id).localeCompare(String(b.id));
    const give = (e, o, onlyPo) => {
      const slot = res[o.id][e.item], r = rem[e.id], got = {};
      let took = 0;
      SIZES.forEach(s => {
        const need = Math.max(0, (o.sizes[s] || 0) - (slot.ph[s] || 0)), have = r.ph[s] || 0, t = Math.min(need, have);
        if (t > 0) { got[s] = t; took += t; }
      });
      if (!took) return;
      const ch = {};
      SIZES.forEach(s => {
        const p = got[s] || 0; if (!p) return;
        const good = (e.good || {})[s] || 0, inv = (e.inv || {})[s] || 0;
        let c = (r.ph[s] || 0) - p <= 0 ? (r.ch[s] || 0) : Math.min(r.ch[s] || 0, good ? Math.round(p * inv / good) : 0);
        if (c < 0) c = 0; if (c) ch[s] = c;
        r.ph[s] -= p; r.ch[s] = (r.ch[s] || 0) - c;
        slot.ph[s] = (slot.ph[s] || 0) + p; slot.ch[s] = (slot.ch[s] || 0) + c;
        r.used[s] = (r.used[s] || 0) + p;
      });
      slot.parts.push({ eid: e.id, challanNo: e.challanNo, adate: e.adate, po: e.po, ch, ph: got, byPo: !!onlyPo });
      if (!slot.refs.includes(e.challanNo)) slot.refs.push(e.challanNo);
    };
    const fifo = fifoSort(orders);
    // phase 1: PO lines -> their PO orders
    live.filter(e => !e.opening && poTokens(e.po).length).sort(byDate).forEach(e => {
      const pos = poTokens(e.po);
      fifo.filter(o => pos.includes(o.orderNo) && accepts(o, e)).forEach(o => give(e, o, true));
    });
    // phase 2: the rest -> FIFO by Ex-Factory (opening stock joins only when stockAuto is on)
    live.filter(e => !e.opening || opts.stockAuto).sort(byDate).forEach(e => {
      fifo.filter(o => accepts(o, e)).forEach(o => give(e, o, false));
    });
    const leftovers = live.map(e => {
      const r = rem[e.id], ch = {}, ph = {};
      SIZES.forEach(s => { if (r.ch[s] > 0) ch[s] = r.ch[s]; if (r.ph[s] > 0) ph[s] = r.ph[s]; });
      return { entry: e, ch, ph, left: sumMap(ph), leftCh: sumMap(ch), total: sumMap(e.good || {}), totalCh: sumMap(e.inv || {}), used: sumMap(r.used) };
    });
    return { byOrder: res, leftovers };
  }

  /* ---------- fixed Article -> Item map (from the "Bottom Local Supplier" file, Sheet6) ----------
     Which items (Insocks / IMEVA / Rubber) each article needs. Fixed: it beats baseline / sheet detection.
     Only a manual per-article override (Settings) is stronger. Articles not in the map fall back to the old auto logic. */
  const DEFAULT_ITEM_MAP = {"200112":["Insocks","IMEVA","Rubber"],"200421W":["Insocks"],"200251W":["Insocks"],"200421-CML":["Insocks"],"108197":["Insocks"],"200421W-CML":["Insocks"],"200251":["Insocks"],"108055W":["Insocks"],"77522":["Insocks","IMEVA","Rubber"],"200454W":["Insocks","IMEVA","Rubber"],"200056W":["Insocks","IMEVA","Rubber"],"200421":["Insocks"],"200523":["Insocks"],"77526":["Insocks","IMEVA","Rubber"],"77157W":["Insocks","IMEVA","Rubber"],"77526W":["Insocks","IMEVA","Rubber"],"200056":["Insocks","IMEVA","Rubber"],"200454":["Insocks","IMEVA","Rubber"],"108055":["Insocks"],"77157":["Insocks","IMEVA","Rubber"],"108427":["IMEVA","Rubber"]};
  let ITEM_MAP = DEFAULT_ITEM_MAP;
  const artKey = a => String(a == null ? '' : a).trim().toUpperCase();
  function normItemMap(m) { const o = {}; for (const k in (m || {})) { const its = ITEMS.filter(i => (m[k] || []).includes(i)); if (its.length) o[artKey(k)] = its; } return o; }
  function setItemMap(m) { ITEM_MAP = m && Object.keys(m).length ? normItemMap(m) : DEFAULT_ITEM_MAP; }
  const getItemMap = () => ITEM_MAP;
  const fixedItems = a => ITEM_MAP[artKey(a)] || null;
  function parseItemMapWorkbook(XLSX, wb) {
    let best = null;
    wb.SheetNames.forEach(name => {
      const ws = wb.Sheets[name]; if (!ws || !ws['!ref']) return;
      const rows = XLSX.utils.sheet_to_json(ws, { header: 1, defval: null, raw: true });
      for (let r = 0; r < rows.length; r++) {
        const cols = {};
        (rows[r] || []).forEach((v, c) => {
          const s = String(v == null ? '' : v).toLowerCase();
          if (/insock/.test(s)) cols.Insocks = c; else if (/midsole|imeva/.test(s)) cols.IMEVA = c; else if (/outsole|rubber/.test(s)) cols.Rubber = c;
        });
        if (Object.keys(cols).length < 2) continue;
        const map = {};
        for (let q = r + 1; q < rows.length; q++) for (const it in cols) {
          const v = (rows[q] || [])[cols[it]]; if (v == null || String(v).trim() === '') continue;
          const a = artKey(v); (map[a] = map[a] || []); if (!map[a].includes(it)) map[a].push(it);
        }
        const n = Object.keys(map).length;
        if (n && (!best || n > best.count)) best = { sheet: name, map: normItemMap(map), count: n };
        break;
      }
    });
    if (!best) throw new Error('Article/Insocks/Midsole (IMEVA)/Outsole (Rubber) column wala sheet paini.');
    return best;
  }

  /* items that matter for an article: sheets seen + baseline + items that actually have entries */
  function applicableItems(article, articleItems, entries) {
    const set = new Set((articleItems && articleItems[article]) || []);
    entries.forEach(e => { if (e.articles.includes(article)) set.add(e.item); });
    return ITEMS.filter(i => set.has(i));
  }
  function enabledItems(article, articleItems, entries, override) {
    const ov = override && override[article];
    if (ov && ov.length) return ITEMS.filter(i => ov.includes(i));
    const fx = fixedItems(article);
    if (fx) return ITEMS.filter(i => fx.includes(i));
    return applicableItems(article, articleItems, entries);
  }
  function computeStatus(order, alloc, items) {
    if (order.statusOverride) return order.statusOverride;
    if (!items.length) return 'Not Received';
    let anyPh = false, allFull = true, anyNeed = false;
    items.forEach(it => {
      SIZES.forEach(s => {
        const need = order.sizes[s] || 0, got = alloc[it].ph[s] || 0;
        if (got > 0) anyPh = true;
        if (need > 0) { anyNeed = true; if (got < need) allFull = false; }
      });
    });
    if (anyNeed && allFull) return 'Received';
    return anyPh ? 'Partial' : 'Not Received';
  }

  /* manual adjustments: applied AFTER the allocation.
     adj = { id, createdAt, item, kind: 'ph'|'ch'|'both', qty, note, from: {t:'order'|'none', id, size}, to: {...} } */
  function applyAdjustments(byOrder, extra, adjs) {
    const put = (ep, item, kind, size, delta) => {
      if (!ep || ep.t === 'none') return;
      if (ep.t === 'order') {
        const slot = byOrder[ep.id] && byOrder[ep.id][item]; if (!slot) return;
        slot[kind][size] = (slot[kind][size] || 0) + delta;
        slot.adj[kind][size] = (slot.adj[kind][size] || 0) + delta;
        if (!slot.refs.includes('Manual adj')) slot.refs.push('Manual adj');
        let mp = slot.parts.find(x => x.manual);
        if (!mp) { mp = { eid: 'manual', manual: true, challanNo: 'Manual adjust', adate: '', ch: {}, ph: {} }; slot.parts.push(mp); }
        mp[kind][size] = (mp[kind][size] || 0) + delta;
      }
    };
    (adjs || []).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(a => {
      (a.kind === 'both' ? ['ch', 'ph'] : [a.kind]).forEach(k => {
        put(a.from, a.item, k, a.from.size, -a.qty);
        put(a.to, a.item, k, a.to.size, +a.qty);
      });
    });
  }
  function describeAdj(a, orders) {
    const nm = ep => ep.t === 'order' ? (() => { const o = orders.find(x => x.id === ep.id); return o ? o.article + ' ' + o.orderNo + (o.exFactory ? ' (' + o.exFactory + ')' : '') : '(order nai)'; })()
      : ep.t === 'stock' ? 'WH Stock ' + ep.article
      : (ep === a.from ? 'Notun add' : 'Remove');
    const kind = a.kind === 'both' ? 'Challan+Physical' : a.kind === 'ph' ? 'Physical' : 'Challan';
    return a.item + ' ' + kind + ': ' + nm(a.from) + (a.from.t === 'none' ? '' : ' size ' + a.from.size) + ' -> ' + nm(a.to) + (a.to.t === 'none' ? '' : ' size ' + a.to.size) + ', ' + a.qty + ' pcs' + (a.note ? ' | ' + a.note : '');
  }

  /* WH Stock endpoints of manual adjustments (physical only): take from / add to the leftover pool of an article+item */
  function applyStockAdjustments(leftovers, adjs) {
    (adjs || []).slice().sort((a, b) => (a.createdAt || 0) - (b.createdAt || 0)).forEach(a => {
      if (a.kind === 'ch') return;
      if (a.from && a.from.t === 'stock') {
        let need = a.qty;
        leftovers.filter(l => l.entry.articles.includes(a.from.article) && l.entry.item === a.item && (l.ph[a.from.size] || 0) > 0)
          .sort((x, y) => String(x.entry.adate || '').localeCompare(String(y.entry.adate || ''))).forEach(l => {
            if (need <= 0) return;
            const t = Math.min(need, l.ph[a.from.size]); l.ph[a.from.size] -= t; l.left -= t; l.used += t; need -= t;
          });
      }
      if (a.to && a.to.t === 'stock') {
        const ph = {}; ph[a.to.size] = a.qty;
        leftovers.push({ entry: { id: 'adj|' + a.id, articles: [a.to.article], item: a.item, color: '', challanNo: 'Manual adjust', adate: '', manual: true, active: true, good: ph, inv: {} }, ch: {}, ph, left: a.qty, leftCh: 0, total: a.qty, totalCh: 0, used: 0 });
      }
    });
  }
  /* WH stock available (physical) for article+item+size, after allocation and adjustments */
  function stockAt(view, article, item, size) {
    return view.leftovers.reduce((t, l) => t + (l.entry.articles.includes(article) && l.entry.item === item ? (l.ph[size] || 0) : 0), 0);
  }

  /* base: baseline docs.  allEntries should already include openingEntries(base) (the app does that). */
  function buildView(orders, allEntries, articleItems, override, adjs, base, opts) {
    opts = opts || {};
    override = override || {};
    const ai = Object.assign({}, articleItems || {});
    const bi = baseArticleItems(base);
    for (const a in bi) ai[a] = bi[a].slice();   // baseline decides which items an article tracks
    const entries = allEntries.filter(e => e.articles.some(a => enabledItems(a, ai, allEntries, override).includes(e.item)));
    const live = entries.filter(e => e.active !== false);
    const opening = openingMap(orders, base);
    const itemsOf = o => enabledItems(o.article, ai, allEntries, override);
    const { byOrder, leftovers } = autoAllocate(orders, live, { opening, base, stockAuto: !!opts.stockAuto, itemsOf });
    applyAdjustments(byOrder, [], adjs);
    applyStockAdjustments(leftovers, adjs);
    const rows = orders.slice().sort((a, b) => (a.seq || 0) - (b.seq || 0)).map((o, i) => {
      const items = enabledItems(o.article, ai, allEntries, override);
      const al = byOrder[o.id];
      const status = computeStatus(o, al, items);
      return { order: o, sn: i + 1, alloc: al, items, manual: !!(override[o.article] && override[o.article].length), adjs: (adjs || []).filter(a => (a.from && a.from.id === o.id) || (a.to && a.to.id === o.id)), status, autoStatus: computeStatus(Object.assign({}, o, { statusOverride: null }), al, items) };
    });
    const entryInfo = {};
    leftovers.forEach(l => { entryInfo[l.entry.id] = { entry: l.entry, total: l.total, totalCh: l.totalCh, used: l.used, left: l.left }; });
    return { rows, leftovers, opening, multi: multiColors(live, base), articleItems: ai, entryInfo };
  }

  /* ---------- Stock + coverage ----------
     Stock  = leftover Received qty (opening WH stock + challans after the cutoff - what is already allocated to orders).
     Coverage: stock is laid over the open balances of the shipments, earliest Ex-Factory first, size wise. */
  function stockAndCoverage(view) {
    const groups = {};
    const gkey = (a, it, c) => a + '|' + it + '|' + c;
    const colorOf = (a, it, c) => view.multi.has(a + '|' + it) ? colorKey(c) : '';
    const grp = (a, it, c, raw) => { const k = gkey(a, it, colorOf(a, it, c)); return (groups[k] = groups[k] || { article: a, item: it, color: colorOf(a, it, c) ? (raw || c) : '', pool: {}, ships: {} }); };
    const orderArticles = new Set(view.rows.map(r => r.order.article));
    view.leftovers.forEach(l => {
      const e = l.entry; if (e.active === false || !l.left) return;
      const a = e.articles.find(x => orderArticles.has(x)) || e.articles[0];
      const g = grp(a, e.item, e.color, e.color);
      for (const s in l.ph) if (l.ph[s] > 0) g.pool[s] = (g.pool[s] || 0) + l.ph[s];
    });
    view.rows.forEach(r => {
      if (r.order.closed) return;
      (r.items.length ? r.items : DEFAULT_ITEMS).forEach(it => {
        const g = grp(r.order.article, it, r.order.color, r.order.color);
        const sh = (g.ships[r.order.exFactory || '-'] = g.ships[r.order.exFactory || '-'] || { exFactory: r.order.exFactory, need: {}, orders: [] });
        sh.orders.push(r.order);
        SIZES.forEach(s => { const n = Math.max(0, (r.order.sizes[s] || 0) - (r.alloc[it].ph[s] || 0)); if (n) sh.need[s] = (sh.need[s] || 0) + n; });
      });
    });
    const out = [];
    Object.values(groups).forEach(g => {
      const pool = Object.assign({}, g.pool), poolStart = Object.assign({}, g.pool);
      const ships = Object.values(g.ships).sort((a, b) => (a.exFactory || '9999').localeCompare(b.exFactory || '9999')).map(sh => {
        const cov = {}, short = {};
        SIZES.forEach(s => { const n = sh.need[s] || 0; if (!n) return; const t = Math.min(n, pool[s] || 0); if (t) { cov[s] = t; pool[s] -= t; } if (n - t) short[s] = n - t; });
        const need = sumMap(sh.need), covered = sumMap(cov), shortT = need - covered;
        return { exFactory: sh.exFactory, orders: sh.orders, need: sh.need, cov, short, needT: need, covT: covered, shortT, state: !need ? 'Complete' : shortT === 0 ? 'Covered' : covered ? 'Partly' : 'Short' };
      });
      const free = {}; for (const s in pool) if (pool[s] > 0) free[s] = pool[s];
      if (!sumMap(poolStart) && !ships.length) return;
      out.push({ article: g.article, item: g.item, color: g.color, stock: poolStart, stockT: sumMap(poolStart), ships, free, freeT: sumMap(free) });
    });
    out.sort((a, b) => a.article.localeCompare(b.article) || ITEMS.indexOf(a.item) - ITEMS.indexOf(b.item) || String(a.color).localeCompare(b.color));
    return out;
  }


  /* ---------- size mapping ----------
     For some articles the supplier / receive report labels sizes half a size higher than the order
     (order 7 = report 7.5). shift k = number of half-size steps: order size = report size - k steps. */
  function shiftSizes(m, k) {
    if (!k) return Object.assign({}, m);
    const o = {};
    for (const s in m) { const i = SIZES.indexOf(s) - k; if (i >= 0 && i < SIZES.length) o[SIZES[i]] = (o[SIZES[i]] || 0) + m[s]; }
    return o;
  }
  function shiftOf(e, shifts) {
    if (!shifts) return 0;
    for (const a of (e.articles || [])) { const v = shifts[a + '|' + e.item]; if (v) return v; }
    return 0;
  }
  function effEntries(entries, shifts) {
    return (entries || []).map(e => {
      const k = e.opening ? 0 : shiftOf(e, shifts);
      return k ? Object.assign({}, e, { inv: shiftSizes(e.inv, k), good: shiftSizes(e.good, k), shift: k }) : e;
    });
  }
  /* compare challan qty with the order of the same PO: which shift fits best? */
  function detectShifts(entries, orders, shifts) {
    const acc = {};
    (entries || []).filter(e => !e.opening && poTokens(e.po).length).forEach(e => {
      const pos = poTokens(e.po);
      (e.articles || []).forEach(a => {
        const ords = orders.filter(o => o.article === a && pos.includes(o.orderNo) && orderFits(o, e, null));
        if (!ords.length) return;
        const need = {}; ords.forEach(o => SIZES.forEach(z => { need[z] = (need[z] || 0) + (o.sizes[z] || 0); }));
        const key = a + '|' + e.item, r = (acc[key] = acc[key] || { key, article: a, item: e.item, n: 0, num: { '-1': 0, '0': 0, '1': 0 }, den: { '-1': 0, '0': 0, '1': 0 } });
        r.n++;
        [-1, 0, 1].forEach(k => {
          const g = shiftSizes(e.good, k);
          SIZES.forEach(z => { const x = need[z] || 0, y = g[z] || 0; if (x || y) { r.num[k] += Math.min(x, y); r.den[k] += Math.max(x, y); } });
        });
      });
    });
    return Object.values(acc).map(r => {
      const sc = {}; [-1, 0, 1].forEach(k => { sc[k] = r.den[k] ? r.num[k] / r.den[k] : 0; });
      const best = [0, 1, -1].sort((a, b) => sc[b] - sc[a] || Math.abs(a) - Math.abs(b))[0];
      const cur = (shifts && shifts[r.key]) || 0;
      return { key: r.key, article: r.article, item: r.item, n: r.n, scores: sc, best, current: cur, suggest: best !== cur && sc[best] >= 0.7 && sc[best] - sc[cur] >= 0.25 };
    }).filter(r => r.suggest);
  }

  /* ---------- 5) Excel export ---------- */
  async function buildExport(ExcelJS, view, entries, opts) {
    opts = opts || {};
    const wb = new ExcelJS.Workbook();
    const ws = wb.addWorksheet(opts.sheetName || 'Material Status', { views: [{ state: 'frozen', xSplit: 9, ySplit: 1 }] });
    const SC0 = 10, SCN = SC0 + SIZES.length - 1, TOT = SCN + 1, REM = TOT + 1;
    const L = n => { let s = ''; while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); } return s; };
    const head = ['S/N', 'Status', 'Article No.', 'Order No.', 'Shoe Order Qty', 'Ex-Factory', 'Row', 'Item', 'Type'].concat(SIZES).concat(['Total', 'Remarks']);
    ws.addRow(head);
    const border = { top: { style: 'thin', color: { argb: 'FFBFBFBF' } }, left: { style: 'thin', color: { argb: 'FFBFBFBF' } }, bottom: { style: 'thin', color: { argb: 'FFBFBFBF' } }, right: { style: 'thin', color: { argb: 'FFBFBFBF' } } };
    ws.getRow(1).eachCell(c => { c.font = { bold: true, color: { argb: 'FFFFFFFF' } }; c.fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FF1F4E79' } }; c.alignment = { horizontal: 'center', vertical: 'middle' }; c.border = border; });
    [6, 13, 15, 11, 15, 14, 10, 9, 25].forEach((w, i) => ws.getColumn(i + 1).width = w);
    for (let c = SC0; c <= SCN; c++) ws.getColumn(c).width = 6.2;
    ws.getColumn(TOT).width = 9; ws.getColumn(REM).width = 48;
    const statusFill = { Received: 'FFC6EFCE', Partial: 'FFFFEB9C', 'Not Received': 'FFFFC7CE' };
    let r = 2;
    view.rows.forEach((v, idx) => {
      const o = v.order, top = r;
      ws.getCell(r, 1).value = opts.renumber ? idx + 1 : v.sn; ws.getCell(r, 2).value = v.status; ws.getCell(r, 3).value = o.article + (o.color ? ' (' + o.color + ')' : ''); ws.getCell(r, 4).value = o.orderNo;
      ws.getCell(r, 5).value = o.shoeQty; ws.getCell(r, 6).value = o.exFactory ? new Date(o.exFactory + 'T00:00:00Z') : null; ws.getCell(r, 6).numFmt = 'dd-mmm-yyyy';
      ws.getCell(r, 7).value = 'Order Qty';
      SIZES.forEach((s, i) => { if (o.sizes[s]) ws.getCell(r, SC0 + i).value = o.sizes[s]; });
      ws.getCell(r, TOT).value = { formula: `SUM(${L(SC0)}${r}:${L(SCN)}${r})`, result: sumMap(o.sizes) };
      ws.mergeCells(r, 7, r, 9);
      if (v.adjs && v.adjs.length) ws.getCell(r, REM).value = 'Manual adjustment: ' + v.adjs.length + ' (Adjustments sheet e dekho)';
      for (let c = 1; c <= REM; c++) { ws.getCell(r, c).font = { bold: true }; if (c >= 7) ws.getCell(r, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFDDEBF7' } }; }
      r++;
      const show = v.items.length ? v.items : DEFAULT_ITEMS;
      show.forEach(it => {
        const a = v.alloc[it], chR = r, phR = r + 1, baR = r + 2, shR = r + 3;
        ws.getCell(chR, 8).value = it;
        ws.mergeCells(chR, 8, shR, 8);
        ws.getCell(chR, 9).value = 'Challan Qty'; ws.getCell(phR, 9).value = 'Physical Qty'; ws.getCell(baR, 9).value = 'Short(-)/Excess(+) Ph-Ch'; ws.getCell(shR, 9).value = 'Short (vs Order Qty)';
        SIZES.forEach((s, i) => {
          const c = SC0 + i;
          if (a.ch[s]) ws.getCell(chR, c).value = a.ch[s];
          if (a.ph[s]) ws.getCell(phR, c).value = a.ph[s];
          const bal = (a.ph[s] || 0) - (a.ch[s] || 0);
          ws.getCell(baR, c).value = { formula: `${L(c)}${phR}-${L(c)}${chR}`, result: bal };
          const sh = (o.sizes[s] || 0) - (a.ph[s] || 0); ws.getCell(shR, c).value = { formula: `${L(c)}${top}-${L(c)}${phR}`, result: sh };
        });
        ws.getCell(chR, TOT).value = { formula: `SUM(${L(SC0)}${chR}:${L(SCN)}${chR})`, result: sumMap(a.ch) };
        ws.getCell(phR, TOT).value = { formula: `SUM(${L(SC0)}${phR}:${L(SCN)}${phR})`, result: sumMap(a.ph) };
        ws.getCell(baR, TOT).value = { formula: `SUM(${L(SC0)}${baR}:${L(SCN)}${baR})`, result: sumMap(a.ph) - sumMap(a.ch) };
        ws.getCell(shR, TOT).value = { formula: `SUM(${L(SC0)}${shR}:${L(SCN)}${shR})`, result: sumMap(o.sizes) - sumMap(a.ph) };
        ws.getCell(chR, REM).value = a.refs.join(', ');
        for (let k = 0; k < 4; k++) for (let c = SC0; c <= TOT; c++) { ws.getCell(chR + k, c).numFmt = k === 2 ? '#,##0;[Red]-#,##0;;' : '#,##0;-#,##0;;'; }
        ws.getCell(baR, 9).font = { italic: true };
        ws.getCell(shR, 9).font = { bold: true, color: { argb: 'FFC00000' } };
        for (let c = SC0; c <= TOT; c++) { ws.getCell(shR, c).font = { bold: true, color: { argb: 'FFC00000' } }; ws.getCell(shR, c).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: 'FFFDE3E1' } }; }
        r += 4;
      });
      const blockRows = 1 + 4 * show.length;
      for (let c = 1; c <= 6; c++) { ws.mergeCells(top, c, top + blockRows - 1, c); ws.getCell(top, c).alignment = { vertical: 'middle', horizontal: 'center' }; }
      ws.getCell(top, 2).fill = { type: 'pattern', pattern: 'solid', fgColor: { argb: statusFill[v.status] || 'FFFFFFFF' } };
      ws.getCell(top, 2).font = { bold: true };
      show.forEach((it, k) => { const cc = ws.getCell(top + 1 + 4 * k, 8); cc.alignment = { vertical: 'middle', horizontal: 'center' }; cc.font = { bold: true }; });
      for (let rr = top; rr < top + blockRows; rr++) for (let c = 1; c <= REM; c++) ws.getCell(rr, c).border = border;
      for (let c = 1; c <= 6; c++) ws.getCell(top, c).font = { bold: true };
    });
    ws.autoFilter = { from: { row: 1, column: 1 }, to: { row: 1, column: REM } };
    ws.pageSetup = { orientation: 'landscape', fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

    // WH Stock sheet (leftover Received qty per article / colour / item)
    const st = wb.addWorksheet('WH Stock');
    st.addRow(['Article', 'Color', 'Item', 'Row'].concat(SIZES).concat(['Total']));
    st.getRow(1).font = { bold: true };
    (opts.coverage || []).filter(g => g.stockT).forEach(g => {
      st.addRow([g.article, g.color, g.item, 'WH Stock'].concat(SIZES.map(s => g.stock[s] || null)).concat([g.stockT]));
      st.addRow([g.article, g.color, g.item, 'Free (shipment cover er por)'].concat(SIZES.map(s => g.free[s] || null)).concat([g.freeT]));
    });
    st.getColumn(1).width = 12; st.getColumn(2).width = 12; st.getColumn(3).width = 10; st.getColumn(4).width = 28;

    // Leftover sheet
    const ex = wb.addWorksheet('Leftover (WH Stock)');
    ex.addRow(['Item', 'Article', 'Challan No', 'A.Date', 'PO-NO', 'Type'].concat(SIZES).concat(['Total']));
    ex.getRow(1).font = { bold: true };
    (view.leftovers || []).filter(l => l.left || l.leftCh).forEach(l => {
      [['ch', 'Challan Qty'], ['ph', 'Physical Qty']].forEach(([k, lab]) => {
        ex.addRow([l.entry.item, l.entry.articles.join(' + ') + (l.entry.color ? ' (' + l.entry.color + ')' : ''), l.entry.challanNo, l.entry.adate, poTokens(l.entry.po).join(', '), lab].concat(SIZES.map(s => l[k][s] || null)).concat([sumMap(l[k])]));
      });
    });
    ex.addRow([]);
    ex.addRow(['Note: ei qty gulo kono order e jay nai (PO/FIFO te open balance nai) - WH Stock.']);
    ex.getColumn(1).width = 10; ex.getColumn(2).width = 22; ex.getColumn(3).width = 18; ex.getColumn(4).width = 12; ex.getColumn(5).width = 20; ex.getColumn(6).width = 14;

    // Challan log
    const lg = wb.addWorksheet('Challan Log');
    lg.addRow(['Item', 'Articles', 'Sheet', 'Challan No', 'A.Date', 'Type'].concat(SIZES).concat(['Total']));
    lg.getRow(1).font = { bold: true };
    entries.filter(e => e.active !== false && !e.opening).sort((a, b) => a.adate.localeCompare(b.adate)).forEach(e => {
      [['inv', 'Challan Qty'], ['good', 'Received (Good)']].forEach(([k, lab]) => {
        lg.addRow([e.item, e.articles.join(' + '), e.sheet, e.challanNo, e.adate, lab].concat(SIZES.map(s => e[k][s] || null)).concat([sumMap(e[k])]));
      });
    });
    lg.getColumn(3).width = 28; lg.getColumn(4).width = 18; lg.getColumn(5).width = 12;
    if (opts.adjustmentTexts && opts.adjustmentTexts.length) {
      const aj = wb.addWorksheet('Adjustments');
      aj.addRow(['Date', 'Adjustment']); aj.getRow(1).font = { bold: true };
      opts.adjustmentTexts.forEach(t => aj.addRow(t));
      aj.getColumn(1).width = 12; aj.getColumn(2).width = 110;
    }
    return wb;
  }

  return {
    SIZES, ITEMS, DEFAULT_ITEMS, ITEM_LABEL, itemFromWord, sizeKey, sumMap, parseDate, classifySheet, normChallan, colorKey, challanMatches,
    parseTemplateWorkbook, buildTemplate, planNewOrders, parseBaselineWorkbook, baseKey, baseArticleItems, openingEntries, openingMap, multiColors, orderFits,
    parseReceiveWorkbook, staleEntries, reconcile, sigOf, keyOf, autoAllocate, stockAt, fifoSort, DEFAULT_ITEM_MAP, setItemMap, getItemMap, fixedItems, parseItemMapWorkbook,
    shiftSizes, shiftOf, effEntries, detectShifts, applicableItems, enabledItems, computeStatus, buildView, stockAndCoverage, buildExport, poTokens, describeAdj
  };
});
