(function () {
  'use strict';
  var API = (window.APP_CONFIG || {}).API_URL || '';
  var STORE = 'ph-equip-catalog-v2', SESSION = 'ph-equip-session';
  var $ = function (id) { return document.getElementById(id); };
  var state = { list: [], cart: [], filter: 'free', loans: [], loanFilter: 'all', token: '', ret: null, loaded: false };

  /* ---------- เครื่องมือ ---------- */
  // สร้างหน้าจอด้วย textContent เท่านั้น ข้อมูลจากชีตจึงแทรกโค้ดเข้ามาไม่ได้
  function el(tag, props) {
    var n = document.createElement(tag), i;
    for (var k in props || {}) {
      if (k === 'class') n.className = props[k];
      else if (k === 'on') for (var ev in props.on) n.addEventListener(ev, props.on[ev]);
      else if (k in n) n[k] = props[k]; else n.setAttribute(k, props[k]);
    }
    for (i = 2; i < arguments.length; i++) if (arguments[i] != null) n.append(arguments[i]);
    return n;
  }
  function tidy(s) { return String(s == null ? '' : s).replace(/([\u0E31\u0E34-\u0E3A\u0E47-\u0E4E]{1,2})\1+/g, '$1').replace(/\s+/g, ' ').trim(); }
  function fold(s) { return tidy(s).toLowerCase().replace(/[็-๎\s.\-\/]/g, ''); }
  function iso(d) { return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0'); }
  function today() { return iso(new Date()); }
  function thai(s) {
    if (!s) return '';
    var p = s.split('-');
    return new Date(+p[0], +p[1] - 1, +p[2]).toLocaleDateString('th-TH', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  }
  function slashToIso(s) {
    var m = /^(\d{1,2})\/(\d{1,2})\/(\d{4})/.exec(s || '');
    if (!m) return '';
    var y = +m[3] > 2400 ? +m[3] - 543 : +m[3];
    return y + '-' + m[2].padStart(2, '0') + '-' + m[1].padStart(2, '0');
  }
  function newId() {
    var a = crypto.getRandomValues(new Uint8Array(16));
    return Array.from(a, function (b) { return b.toString(16).padStart(2, '0'); }).join('');
  }
  // เลือกไอคอนจากชื่ออุปกรณ์ บรรทัดบนมีสิทธิ์ก่อน เพิ่มคำใหม่ได้ที่นี่
  var ICONS = [
    ['micro', /จุลทรรศน์/], ['mic', /ไมโครโฟน|ไมค์|ลำโพง|เครื่องเสียง/], ['projector', /projector|โปรเจ/i], ['printer', /ถ่ายเอกสาร|พิมพ์|ปริ้น|printer|สแกน/i],
    ['computer', /คอมพิวเตอร์|โน้ตบุ๊ก|โน๊ตบุ๊|จอภาพ|โทรทัศน์|computer|notebook/i], ['heart', /ฟื้นคืนชีพ|cpr|aed|หัวใจ/i], ['bone', /กระดูก|โครงร่าง|ฟัน/],
    ['baby', /ทารก|ปฏิสนธิ|เอ็มบริโอ|ครรภ์|คลอด/], ['bowl', /อาหาร/], ['chair', /ตู้โชว์/], ['doll', /หุ่น|แบบจำลอง|โมเดล/], ['bp', /ความดัน/], ['scale', /ชั่ง|องค์ประกอบในร่างกาย/], ['pipette', /ดูดจ่าย|ปิเปต|pipette|ฉีดยา/i],
    ['drop', /น้ำตาล|เบาหวาน|ฮีโม|เลือด|ออกซิเจน/], ['thermo', /อุณ|ความร้อน|ความชื้น|ปรอท|เทอร์โม/], ['steth', /หูฟัง/], ['ear', /หู/], ['bag', /กระเป๋า|ปฐมพยาบาล|เย็บแผล/],
    ['ruler', /สายวัด|ส่วนสูง|ไม้บรรทัด|ตลับเมตร|คาลิป|เครื่องวัด/], ['bowl', /อับสำลี|ฟอร์เซป|กระโถน|ถาด|ชาม|อ่าง|หม้อ/], ['chair', /เก้าอี้|โต๊ะ|เตียง|ตู้|ชั้นวาง|รถเข็น/],
    ['flask', /สาร|ทดลอง|บีกเกอร์|ขวด|หลอด|ปั่น|ตู้อบ|เพาะเชื้อ/], ['steth', /ตรวจ/]
  ];
  function iconFor(name) { var n = tidy(name), m = ICONS.find(function (x) { return x[1].test(n); }); return m ? m[0] : 'box'; }
  function icon(id, cls) {
    var ns = 'http://www.w3.org/2000/svg', s = document.createElementNS(ns, 'svg'), u = document.createElementNS(ns, 'use');
    s.setAttribute('class', cls || 'ic'); s.setAttribute('aria-hidden', 'true'); u.setAttribute('href', '#i-' + id); s.append(u);
    return s;
  }
  var toastTimer;
  function toast(t) {
    $('toast').textContent = t; $('toast').classList.add('on');
    clearTimeout(toastTimer); toastTimer = setTimeout(function () { $('toast').classList.remove('on'); }, 3200);
  }
  function busy(btn, label) {
    var old = btn.textContent; btn.disabled = true; btn.textContent = label;
    return function () { btn.disabled = false; btn.textContent = old; };
  }

  async function call(body) {
    if (!API) throw Object.assign(new Error('ยังไม่ได้ตั้งค่า API_URL ในไฟล์ config.js'), { code: 'SETUP' });
    var ctl = new AbortController(), timer = setTimeout(function () { ctl.abort(); }, 60000), data;
    try {
      // text/plain ทำให้เบราว์เซอร์ส่งตรงได้ เพราะ Apps Script ไม่รองรับ preflight
      var res = await fetch(API, body
        ? { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body), credentials: 'omit', signal: ctl.signal }
        : { credentials: 'omit', signal: ctl.signal });
      data = await res.json();
    } catch (e) {
      throw Object.assign(new Error('เชื่อมต่อระบบไม่ได้ กรุณาตรวจอินเทอร์เน็ตแล้วลองใหม่'), { code: 'NETWORK' });
    } finally { clearTimeout(timer); }
    if (!data || !data.ok) throw Object.assign(new Error(data && data.error || 'เกิดข้อผิดพลาด'), { code: data && data.code });
    return data;
  }

  /* ---------- รายการอุปกรณ์ ---------- */
  function kind(status) {
    var s = tidy(status);
    return s === 'ชำรุด' ? 'broken' : s === 'จำหน่าย' ? 'gone' : s === 'ใช้งานได้ปกติ' ? 'ok' : 'other';
  }
  function setCatalog(c) {
    state.catalog = c;
    var used = {}, byRef = {};
    c.items.forEach(function (x) { if (/^INV::/.test(x.key)) byRef[x.sequence + '|' + tidy(x.name)] = x; });
    var list = c.rows.map(function (r) {
      var x = byRef[r.sequence + '|' + tidy(r.name)];
      if (x) used[x.key] = 1;
      return make(r, x);
    });
    c.items.forEach(function (x) { if (!used[x.key]) list.push(make(x, x)); });
    state.list = list;
    // ปรับใบยืมตามจำนวนว่างล่าสุด
    var before = state.cart.length;
    state.cart = state.cart.filter(function (line) {
      if (line.key === 'OTHER') return true;
      var it = list.find(function (i) { return i.key === line.key; });
      if (!it || it.available < 1) return false;
      line.max = it.available; line.qty = Math.min(line.qty, line.max);
      return true;
    });
    if (state.cart.length < before) toast('นำรายการที่ถูกยืมหมดแล้วออกจากใบยืม');
    var places = Array.from(new Set(list.map(function (i) { return i.place; }).filter(Boolean))).sort(function (a, b) { return a.localeCompare(b, 'th'); });
    var keep = $('place').value;
    $('place').replaceChildren(el('option', { value: '' }, 'ทุกสถานที่'));
    places.forEach(function (p) { $('place').append(el('option', { value: p }, p)); });
    $('place').value = places.indexOf(keep) >= 0 ? keep : '';
    state.loaded = true;
    render();
  }
  function make(r, x) {
    var code = tidy(r.assetCode);
    var i = {
      key: x ? x.key : '', name: tidy(r.name).replace(/^-\s*/, ''), code: code === '-' ? '' : code, place: tidy(r.place), icon: iconFor(r.name),
      quantity: r.quantity, unit: x ? x.unit : 'ชิ้น', available: x ? x.available : 0, borrowed: x ? x.borrowed : 0,
      kind: r === x ? 'ok' : kind(r.status), status: tidy(r.status), type: x ? x.sourceType : 'ครุภัณฑ์'
    };
    i.search = fold(i.name + i.code + i.status + i.type);
    return i;
  }
  var FILTERS = [
    ['free', 'ยืมได้', function (i) { return i.key && i.available > 0; }],
    ['all', 'ทั้งหมด', function () { return true; }],
    ['out', 'มีคนยืมอยู่', function (i) { return i.borrowed > 0; }],
    ['broken', 'ชำรุด', function (i) { return i.kind === 'broken'; }],
    ['gone', 'จำหน่าย', function (i) { return i.kind === 'gone'; }]
  ];
  function chips(box, defs, current, pick) {
    var focus = box.contains(document.activeElement) && document.activeElement.dataset.id;
    box.replaceChildren.apply(box, defs.map(function (d) {
      var b = el('button', { type: 'button', on: { click: function () { pick(d[0]); } } }, d[1] + ' ' + d[2]);
      b.dataset.id = d[0]; b.setAttribute('aria-pressed', String(d[0] === current));
      return b;
    }));
    if (focus) { var f = box.querySelector('[data-id="' + focus + '"]'); if (f) f.focus(); }
  }
  function render() { renderItems(); renderCart(); }
  function renderItems() {
    if (!state.loaded) return;
    var q = fold($('q').value), place = $('place').value;
    var base = state.list.filter(function (i) { return (!q || i.search.includes(q)) && (!place || i.place === place); });
    chips($('chips'), FILTERS.map(function (f) { return [f[0], f[1], base.filter(f[2]).length]; }), state.filter, function (id) { state.filter = id; renderItems(); });
    var test = FILTERS.find(function (f) { return f[0] === state.filter; })[2], rows = base.filter(test);
    $('count').textContent = 'แสดง ' + rows.length + ' รายการ รวม ' + rows.reduce(function (s, i) { return s + i.quantity; }, 0).toLocaleString('th-TH') + ' ชิ้น';
    $('updated').textContent = 'ข้อมูลทะเบียน ณ ' + new Date(state.catalog.updatedAt).toLocaleString('th-TH', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) + ' น.';
    if (!rows.length) {
      $('items').replaceChildren(el('li', { class: 'empty' }, icon('search', 'ic big'), el('p', {}, 'ไม่พบอุปกรณ์ที่ตรงกับเงื่อนไข'),
        el('button', { type: 'button', class: 'btn line', on: { click: function () { $('q').value = ''; $('place').value = ''; state.filter = 'all'; renderItems(); $('q').focus(); } } }, 'ล้างตัวกรอง')));
      return;
    }
    $('items').replaceChildren.apply($('items'), rows.map(itemRow));
  }
  function itemRow(i) {
    var thumb = el('div', { class: 'thumb' }, icon(i.icon));
    var stock = el('div', { class: 'stock' });
    if (i.key && i.available > 0) stock.append(el('b', {}, 'ว่าง ' + i.available + ' ' + i.unit), el('small', {}, i.borrowed ? 'ถูกยืม ' + i.borrowed + ' จาก ' + i.quantity : 'จากทั้งหมด ' + i.quantity));
    else if (i.kind === 'broken') stock.append(el('span', { class: 'tag amber' }, 'ชำรุด'));
    else if (i.kind === 'gone') stock.append(el('span', { class: 'tag' }, 'จำหน่าย'));
    else if (i.borrowed > 0) stock.append(el('span', { class: 'tag red' }, 'ถูกยืมหมด'));
    else stock.append(el('span', { class: 'tag' }, i.kind === 'ok' ? 'ยืมไม่ได้' : i.status || 'ไม่ระบุสถานะ'));
    var act = el('div', { class: 'act' });
    act.dataset.key = i.key;
    fillAct(act, i);
    return el('li', { class: 'item' }, thumb, el('div', { class: 'info' }, el('h3', {}, i.name), el('p', { class: 'sub' }, [i.code, i.place].filter(Boolean).join(' · ') || i.type)), stock, act);
  }
  function fillAct(act, i) {
    var line = i.key && state.cart.find(function (l) { return l.key === i.key; });
    if (line) act.replaceChildren(stepper(line));
    else if (i.key && i.available > 0) act.replaceChildren(el('button', { type: 'button', class: 'btn add', 'aria-label': 'ยืม ' + i.name, on: { click: function () {
      state.cart.push({ key: i.key, name: i.name, unit: i.unit, max: i.available, qty: 1 }); changed();
      var b = act.querySelector('.step button'); if (b) b.focus({ preventScroll: true });
    } } }, 'ยืม'));
    else act.replaceChildren();
  }

  /* ---------- ใบยืม ---------- */
  function stepper(line) {
    function set(v) { line.qty = Math.max(1, Math.min(line.max || 9999, Math.floor(+v) || 1)); changed(); }
    return el('div', { class: 'step', role: 'group', 'aria-label': 'จำนวน ' + line.name },
      el('button', { type: 'button', 'aria-label': line.qty > 1 ? 'ลดจำนวน' : 'นำออกจากใบยืม', on: { click: function () { if (line.qty > 1) set(line.qty - 1); else drop(line); } } }, '−'),
      el('input', { type: 'number', inputMode: 'numeric', min: 1, max: line.max || 9999, value: line.qty, 'aria-label': 'จำนวน', on: { change: function (e) { set(e.target.value); }, keydown: function (e) { if (e.key === 'Enter') { e.preventDefault(); e.target.blur(); } } } }),
      el('button', { type: 'button', 'aria-label': 'เพิ่มจำนวน', disabled: !!line.max && line.qty >= line.max, on: { click: function () { set(line.qty + 1); } } }, '+'));
  }
  function drop(line) { state.cart.splice(state.cart.indexOf(line), 1); changed(); }
  function changed() {
    state.requestId = '';        // ใบยืมเปลี่ยน = คำขอใหม่
    var a = document.activeElement, step = a && a.closest('.step'), li = step && a.closest('li');
    var at = li && { list: li.parentNode.id === 'items' ? 'items' : a.closest('#cart,#cartSmall').id, row: Array.from(li.parentNode.children).indexOf(li), n: Array.from(step.children).indexOf(a) };
    document.querySelectorAll('.act').forEach(function (a) {
      var i = a.dataset.key && state.list.find(function (x) { return x.key === a.dataset.key; });
      if (i) fillAct(a, i);
    });
    renderCart();
    if (at) {   // คืนโฟกัสให้ผู้ใช้คีย์บอร์ดหลังวาดใหม่
      var row = $(at.list).querySelectorAll('li')[at.row], t = row && (row.querySelectorAll('.step > *')[at.n] || row.querySelector('.act button'));
      if (t && t.disabled) t = row.querySelector('.step > *');
      if (t) t.focus({ preventScroll: true });
    }
  }
  function lines() {
    return el.apply(null, ['ul', { class: 'lines' }].concat(state.cart.map(function (l) {
      return el('li', {}, el('p', {}, icon(iconFor(l.name)), l.name), el('div', { class: 'ctl' }, stepper(l), el('button', { type: 'button', class: 'link', 'aria-label': 'ลบ ' + l.name, on: { click: function () { drop(l); } } }, 'ลบ')));
    })));
  }
  function renderCart() {
    var n = state.cart.length, total = state.cart.reduce(function (s, l) { return s + l.qty; }, 0);
    if (!n) {
      $('cart').replaceChildren(icon('bag', 'ic big'), el('p', { class: 'cart-empty' }, 'กด “ยืม” ที่อุปกรณ์ที่ต้องการ เลือกได้หลายรายการในใบเดียว'));
      $('cartSmall').replaceChildren();
      if ($('dlgBorrow').open) $('dlgBorrow').close();
    } else {
      $('cart').replaceChildren(lines(), el('button', { type: 'button', class: 'btn main', on: { click: openBorrow } }, 'กรอกข้อมูลผู้ยืม'));
      $('cartSmall').replaceChildren(lines());
    }
    $('bar').hidden = !n || location.hash === '#staff';
    $('barBtn').textContent = 'กรอกใบยืม ' + n + ' รายการ (' + total + ' ชิ้น)';
    $('borrowBtn').textContent = 'ยืนยันการยืม ' + total + ' ชิ้น';
  }
  function openBorrow() {
    if (!$('borrowDate').value) $('borrowDate').value = today();
    dateHints(); $('borrowErr').textContent = ''; $('dlgBorrow').showModal();
  }
  function dateHints() {
    $('dueDate').min = $('borrowDate').value;
    $('borrowDateTh').textContent = thai($('borrowDate').value); $('dueDateTh').textContent = thai($('dueDate').value); $('rDateTh').textContent = thai($('rDate').value);
  }
  function invalid(id, msg, err) { $(id).setAttribute('aria-invalid', 'true'); $(err).textContent = msg; $(id).focus(); }
  async function submitBorrow(e) {
    e.preventDefault();
    if ($('borrowBtn').disabled) return;
    $('borrowErr').textContent = '';
    this.querySelectorAll('[aria-invalid]').forEach(function (n) { n.removeAttribute('aria-invalid'); });
    var digits = $('phone').value.replace(/\D/g, '');
    if (!$('borrower').value.trim()) return invalid('borrower', 'กรุณากรอกชื่อ–นามสกุลผู้ยืม', 'borrowErr');
    if (!$('isStaff').checked && !/^\d{8,13}$/.test($('studentId').value.trim())) return invalid('studentId', 'กรุณากรอกรหัสนักศึกษาเป็นตัวเลข', 'borrowErr');
    if (digits.length < 9 || digits.length > 10) return invalid('phone', 'กรุณากรอกเบอร์โทร 9–10 หลัก', 'borrowErr');
    if (!$('borrowDate').value) return invalid('borrowDate', 'กรุณาเลือกวันที่ยืม', 'borrowErr');
    if ($('dueDate').value && $('dueDate').value < $('borrowDate').value) return invalid('dueDate', 'กำหนดคืนต้องไม่ก่อนวันที่ยืม', 'borrowErr');
    var p = {};
    ['borrower', 'department', 'phone', 'issuer', 'borrowDate', 'dueDate', 'purpose', 'note'].forEach(function (k) { p[k] = $(k).value; });
    p.isStaff = $('isStaff').checked; p.studentId = $('studentId').value.trim();
    p.items = state.cart.map(function (l) { return { itemKey: l.key, customItemName: l.key === 'OTHER' ? l.name : '', quantity: l.qty }; });
    state.requestId = state.requestId || newId();
    var done = busy($('borrowBtn'), 'กำลังบันทึก…'), slip = state.cart.slice();
    $('borrowForm').inert = true;
    try {
      var r = await call({ action: 'borrow', requestId: state.requestId, website: $('website').value, payload: p });
      done(); state.requestId = ''; state.cart = [];
      $('dlgBorrow').close(); this.reset(); $('studentId').disabled = false;
      if (r.items) update(r.items); else { render(); load(); }
      $('doneBody').replaceChildren(el('p', {}, r.message), r.transactionId && !r.message.includes(r.transactionId) ? el('p', {}, 'เลขที่ใบยืม ' + r.transactionId) : null,
        el('p', { class: 'sub' }, 'ผู้ยืม ' + p.borrower + (p.dueDate ? ' · กำหนดคืน ' + thai(p.dueDate) : '')),
        el.apply(null, ['ul', { class: 'slip' }].concat(slip.map(function (l) { return el('li', {}, el('span', {}, l.name), el('span', {}, l.qty + ' ' + l.unit)); }))));
      $('dlgDone').showModal();
    } catch (err) {
      done(); $('borrowErr').textContent = err.message;
      // เน็ตหลุด: เก็บรหัสคำขอเดิมไว้ กดซ้ำแล้วไม่บันทึกซ้ำ
      if (err.code !== 'NETWORK') state.requestId = '';
      if (err.code === 'STOCK') load();
    } finally { $('borrowForm').inert = false; }
  }
  function update(items) { setCatalog({ rows: state.catalog.rows, updatedAt: state.catalog.updatedAt, items: items }); save(); }
  function save() { try { localStorage.setItem(STORE, JSON.stringify(state.catalog)); } catch (e) { /* พื้นที่เต็มหรือปิดไว้ */ } }

  async function load() {
    $('notice').hidden = true;
    try { setCatalog((await call()).catalog); save(); }
    catch (err) {
      $('notice').replaceChildren(el('span', {}, err.message + (state.loaded ? ' (กำลังแสดงข้อมูลที่บันทึกไว้ก่อนหน้า)' : '')),
        el('button', { type: 'button', class: 'btn line', on: { click: load } }, 'ลองใหม่'));
      $('notice').hidden = false;
      if (!state.loaded) $('items').replaceChildren(el('li', { class: 'empty' }, 'ยังแสดงรายการไม่ได้'));
    }
  }

  /* ---------- เจ้าหน้าที่ ---------- */
  function setToken(t) { state.token = t; try { t ? sessionStorage.setItem(SESSION, t) : sessionStorage.removeItem(SESSION); } catch (e) { /* ใช้ในหน่วยความจำแทน */ } }
  function lock(msg) {
    setToken(''); state.loans = []; $('loans').replaceChildren(); if ($('dlgReturn').open) $('dlgReturn').close();
    $('staff').hidden = true; $('login').hidden = false; $('loginErr').textContent = msg || '';
  }
  function open(loans) { state.loans = loans; $('login').hidden = true; $('staff').hidden = false; renderLoans(); }
  function late(x) { var d = slashToIso(x.dueDate); return !!d && d < today(); }
  function who(r) { r = tidy(r); var m = /^(\d{8,13})(@|$)/.exec(r); return m ? 'รหัส ' + m[1] : r; }
  function telLink(p) {
    var d = String(p || '').replace(/\D/g, '');
    if (/^[689]\d{8}$/.test(d)) d = '0' + d;   // ชีตตัดเลข 0 ตัวหน้าของเบอร์มือถือในใบยืมเก่า
    return d.length < 9 ? null : el('a', { class: 'tel', href: 'tel:' + d }, 'โทร ' + d.replace(/^(\d{3})(\d{3})(\d{4})$/, '$1-$2-$3'));
  }
  function renderLoans() {
    var q = fold($('lq').value);
    var rows = state.loans.filter(function (x) { return !q || fold([x.transactionId, x.borrower, x.department, x.phone, x.recorder, x.name, x.assetCode].join(' ')).includes(q); });
    var groups = new Map();
    rows.forEach(function (x) { if (!groups.has(x.transactionId)) groups.set(x.transactionId, []); groups.get(x.transactionId).push(x); });
    var all = Array.from(groups.values()), over = all.filter(function (g) { return g.some(late); });
    chips($('loanChips'), [['all', 'ใบยืมทั้งหมด', all.length], ['late', 'เกินกำหนด', over.length]], state.loanFilter, function (id) { state.loanFilter = id; renderLoans(); });
    var show = state.loanFilter === 'late' ? over : all;
    if (!show.length) return $('loans').replaceChildren(el('p', { class: 'empty' }, icon(state.loans.length ? 'search' : 'done', 'ic big'), state.loans.length ? 'ไม่พบรายการที่ตรงกับเงื่อนไข' : 'ไม่มีรายการค้างคืน'));
    $('loans').replaceChildren.apply($('loans'), show.map(function (g) {
      var h = g[0], isLate = g.some(late), due = slashToIso(h.dueDate);
      return el.apply(null, ['article', { class: 'loan' },
        el('div', { class: 'loan-h' }, el('div', {}, el('h3', {}, h.borrower || 'ไม่ระบุชื่อ'), el('p', { class: 'sub' }, [h.department, who(h.recorder), 'ใบยืม ' + h.transactionId].filter(Boolean).join(' · ')), telLink(h.phone)),
          el('div', { class: 'due' }, el('span', { class: 'tag ' + (isLate ? 'red' : 'green') }, isLate ? 'เกินกำหนด' : 'กำลังยืม'), el('p', { class: 'sub' }, 'กำหนดคืน ' + (due ? thai(due) : h.dueDate || 'ไม่ระบุ'))))
      ].concat(g.map(function (x) {
        return el('div', { class: 'loan-i' }, el('div', { class: 'nm' }, el('p', {}, icon(iconFor(x.name)), tidy(x.name)), el('span', { class: 'sub' }, tidy(x.assetCode) === '-' ? '' : tidy(x.assetCode))),
          el('div', { class: 'stock' }, 'ค้างคืน ' + x.remainingQuantity, el('small', {}, 'ยืม ' + x.borrowedQuantity + ' คืนแล้ว ' + x.returnedQuantity)),
          el('button', { type: 'button', class: 'btn add', 'aria-label': 'รับคืน ' + tidy(x.name), on: { click: function () { openReturn(x); } } }, 'รับคืน'));
      })));
    }));
  }
  function openReturn(x) {
    state.ret = { x: x, id: newId() };
    $('returnForm').reset(); $('returnErr').textContent = ''; $('rQty').removeAttribute('aria-invalid');
    $('rInfo').replaceChildren('รับคืนจาก', el('strong', {}, x.borrower || 'ไม่ระบุชื่อ'), tidy(x.name) + ' ค้างคืน ' + x.remainingQuantity, el('span', { class: 'sub' }, 'ใบยืม ' + x.transactionId));
    $('rQty').max = x.remainingQuantity; $('rQty').value = x.remainingQuantity; $('rDate').value = today(); dateHints();
    $('dlgReturn').showModal();
  }
  async function submitReturn(e) {
    e.preventDefault();
    if ($('returnBtn').disabled) return;
    var x = state.ret.x, q = +$('rQty').value;
    if (!(q >= 1 && q <= x.remainingQuantity) || q % 1) return invalid('rQty', 'จำนวนที่คืนต้องอยู่ระหว่าง 1 ถึง ' + x.remainingQuantity, 'returnErr');
    if (!$('rDate').value) return invalid('rDate', 'กรุณาเลือกวันที่คืน', 'returnErr');
    $('returnErr').textContent = '';
    var done = busy($('returnBtn'), 'กำลังบันทึก…');
    $('returnForm').inert = true;
    try {
      var r = await call({ action: 'return', token: state.token, requestId: state.ret.id, payload: { rowNumber: x.rowNumber, transactionId: x.transactionId, returnQuantity: q, returnDate: $('rDate').value, note: $('rNote').value } });
      $('dlgReturn').close(); state.loans = r.loans; renderLoans(); toast(r.message);
      if (r.items && state.loaded) update(r.items); else load();
    } catch (err) {
      if (err.code === 'AUTH') lock(err.message); else $('returnErr').textContent = err.message;
      if (err.code !== 'NETWORK') state.ret.id = newId();
    } finally { done(); $('returnForm').inert = false; }
  }
  async function staffCall(btn, label, body, then) {
    var done = busy(btn, label);
    try { then(await call(Object.assign({ token: state.token }, body))); }
    catch (err) { if (err.code === 'AUTH') lock(err.message); else toast(err.message); }
    finally { done(); }
  }
  function route() {
    var staff = location.hash === '#staff';
    document.body.classList.toggle('is-staff', staff);
    $('viewStaff').hidden = !staff; $('viewItems').hidden = staff;
    [['navItems', !staff], ['navStaff', staff]].forEach(function (n) { n[1] ? $(n[0]).setAttribute('aria-current', 'page') : $(n[0]).removeAttribute('aria-current'); });
    renderCart();
    if (staff && state.token && $('staff').hidden) staffCall($('reload'), 'กำลังโหลด…', { action: 'loans' }, function (r) { open(r.loans); });
  }

  /* ---------- เริ่มทำงาน ---------- */
  $('logo').addEventListener('error', function () { this.hidden = true; });
  if ($('logo').complete && !$('logo').naturalWidth) $('logo').hidden = true;
  $('q').addEventListener('input', renderItems);
  $('place').addEventListener('change', renderItems);
  $('lq').addEventListener('input', renderLoans);
  $('barBtn').addEventListener('click', openBorrow);
  $('borrowForm').addEventListener('submit', submitBorrow);
  $('isStaff').addEventListener('change', function () {
    $('studentId').disabled = this.checked;
    if (this.checked) { $('studentId').value = ''; $('studentId').removeAttribute('aria-invalid'); $('borrowErr').textContent = ''; }
  });
  $('borrowForm').addEventListener('input', function (e) {
    state.requestId = '';
    if (e.target.hasAttribute('aria-invalid')) { e.target.removeAttribute('aria-invalid'); $('borrowErr').textContent = ''; }
  });
  $('returnForm').addEventListener('submit', submitReturn);
  ['borrowDate', 'dueDate', 'rDate'].forEach(function (id) { $(id).addEventListener('change', dateHints); });
  document.querySelectorAll('[data-days]').forEach(function (b) {
    b.addEventListener('click', function () {
      var p = ($('borrowDate').value || today()).split('-');
      $('dueDate').value = iso(new Date(+p[0], +p[1] - 1, +p[2] + +b.dataset.days)); state.requestId = ''; dateHints();
    });
  });
  document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', function () { b.closest('dialog').close(); }); });
  $('addOther').addEventListener('click', function () { $('otherForm').reset(); $('dlgOther').showModal(); });
  $('otherForm').addEventListener('submit', function (e) {
    e.preventDefault();
    var name = tidy($('otherName').value);
    if (!name) return;
    if (state.cart.some(function (l) { return l.key === 'OTHER' && fold(l.name) === fold(name); })) toast('มีรายการนี้ในใบยืมแล้ว');
    else { state.cart.push({ key: 'OTHER', name: name, unit: 'ชิ้น', max: 0, qty: 1 }); changed(); toast('เพิ่มลงใบยืมแล้ว'); }
    $('dlgOther').close();
  });
  $('login').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = this.querySelector('button'), done = busy(btn, 'กำลังตรวจสอบ…'), pin = $('pin').value;
    $('pin').value = ''; $('loginErr').textContent = '';
    try { var r = await call({ action: 'login', pin: pin }); setToken(r.token); open(r.loans); }
    catch (err) { $('loginErr').textContent = err.message; $('pin').focus(); }
    finally { done(); }
  });
  $('logout').addEventListener('click', function () { call({ action: 'logout', token: state.token }).catch(function () {}); lock(); });
  $('reload').addEventListener('click', function () { staffCall(this, 'กำลังโหลด…', { action: 'loans' }, function (r) { open(r.loans); }); });
  $('sync').addEventListener('click', function () { staffCall(this, 'กำลังดึงข้อมูล…', { action: 'refresh' }, function (r) { setCatalog(r.catalog); save(); toast('อัปเดตทะเบียนแล้ว'); }); });
  window.addEventListener('hashchange', route);

  for (var i = 0; i < 6; i++) $('items').append(el('li', { class: 'skel', 'aria-hidden': 'true' }));
  try { state.token = sessionStorage.getItem(SESSION) || ''; } catch (e) { /* ไม่มี */ }
  // แสดงข้อมูลครั้งก่อนทันที แล้วค่อยอัปเดตเบื้องหลัง
  try { var old = JSON.parse(localStorage.getItem(STORE)); if (old && old.rows && old.items) setCatalog(old); } catch (e) { /* โหลดใหม่ */ }
  route();
  load();
})();
