(function () {
  'use strict';

  const API_URL = ((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL;
  const MAX_SIDE = 1600;          // ย่อภาพด้านยาวสุดไม่เกินนี้ (px)
  const MAX_UPLOAD = 8 * 1024 * 1024;
  const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน',
    'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];

  const $ = (s, el) => (el || document).querySelector(s);
  const $$ = (s, el) => Array.from((el || document).querySelectorAll(s));

  let state = null;           // ข้อมูลจาก server
  let files = [];             // [{name, mimeType, data(base64), size, previewUrl}]
  let editing = null;         // {ref, phone}
  let imgState = { original: [], kept: [], added: [], editable: true, max: 3 };

  // ==================== API ====================
  async function apiGet() {
    if (DEMO) return demoState();
    const res = await fetch(API_URL + '?action=state', { method: 'GET' });
    const json = await res.json();
    if (!json.ok) throw new Error(json.error || 'โหลดข้อมูลไม่สำเร็จ');
    return json.data;
  }

  async function apiPost(action, data) {
    if (DEMO) return demoPost(action, data);
    // text/plain เพื่อไม่ให้เกิด CORS preflight กับ Apps Script
    const res = await fetch(API_URL, {
      method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: action, data: data }),
    });
    return res.json();
  }

  // ==================== โหลดข้อมูล ====================
  async function load() {
    $('#demoBanner').hidden = !DEMO;
    try {
      state = await apiGet();
      $('#loadError').hidden = true;
    } catch (e) {
      $('#loadError').textContent = 'โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง (' + e.message + ')';
      $('#loadError').hidden = false;
      return;
    }
    if (state.title) $('#appTitle').textContent = state.title;
    $('#closedNotice').hidden = state.open;
    $('#regForm').hidden = !state.open || !$('#success').hidden;
    renderRegions();
    renderMonths();
    renderSchedule();
    updateAddButtons();
  }

  // ==================== เขต / เดือน ====================
  function renderRegions() {
    const sel = $('#region');
    const current = sel.value;
    sel.innerHTML = '<option value="">— เลือกเขตสุขภาพ —</option>';
    for (let r = 1; r <= 12; r++) {
      const taken = state.oneRegionOnce && state.takenRegions.indexOf(r) > -1;
      const opt = new Option('เขตสุขภาพที่ ' + r + (taken ? ' (ลงทะเบียนแล้ว)' : ''), String(r));
      opt.disabled = taken;
      sel.add(opt);
    }
    if (current && !sel.querySelector('option[value="' + current + '"]').disabled) sel.value = current;
  }

  function availableMonths(region) {
    return state.schedule.filter(s => s.status === 'ว่าง' && (!s.reservedFor || s.reservedFor === region));
  }

  function renderMonths() {
    const grid = $('#monthGrid');
    const region = Number($('#region').value);
    const checked = $('input[name="session"]:checked');
    const prev = checked ? Number(checked.value) : null;
    if (!region) { grid.innerHTML = '<p class="muted">กรุณาเลือกเขตสุขภาพก่อน</p>'; return; }
    const list = availableMonths(region);
    if (!list.length) { grid.innerHTML = '<p class="muted">ไม่มีเดือนว่างสำหรับเขตนี้ กรุณาติดต่อผู้ดูแลระบบ</p>'; return; }
    grid.innerHTML = list.map(s => {
      const id = 'm' + s.session;
      return '<div class="month-card"><input type="radio" name="session" id="' + id + '" value="' + s.session + '"' +
        (prev === s.session ? ' checked' : '') + '><label for="' + id + '">' +
        '<span class="m-name">ครั้งที่ ' + s.session + ' · ' + THAI_MONTHS[s.month - 1] + '</span>' +
        '<span class="m-date">' + esc(s.dateText) + '</span>' +
        (s.reservedFor ? '<span class="m-tag">สงวนไว้สำหรับเขตของท่าน</span>' : '') +
        (s.orgDeadline ? (s.orgEditable
          ? '<span class="m-dl">ส่ง/แก้ไขรายชื่อผู้จัดได้ถึง ' + esc(shortThai(s.orgDeadlineText)) + '</span>'
          : '<span class="m-dl late">เลยกำหนดแก้ไขรายชื่อผู้จัด (' + (state.orgEditDays || 60) + ' วันก่อนจัด)</span>') : '') +
        '</label></div>';
    }).join('');
    // ถ้ามีเดือนที่สงวนให้เขตนี้ เลือกให้อัตโนมัติ
    const reserved = list.find(s => s.reservedFor === region);
    if (!$('input[name="session"]:checked') && reserved) $('#m' + reserved.session).checked = true;
    $$('input[name="session"]', grid).forEach(r => r.addEventListener('change', () => { setErr('session', ''); updateSummary(); updateDeadlineNote(); }));
    updateDeadlineNote();
  }

  function shortThai(t) { return String(t || '').replace(/^วัน\S*ที่\s*/, ''); }

  function updateDeadlineNote() {
    const box = $('#orgDeadlineNote');
    const sess = $('input[name="session"]:checked');
    const s = sess && state ? state.schedule.find(x => x.session === Number(sess.value)) : null;
    if (!s || !s.orgDeadline) { box.hidden = true; return; }
    const days = state.orgEditDays || 60;
    box.className = 'notice deadline' + (s.orgEditable ? '' : ' late');
    box.innerHTML = s.orgEditable
      ? 'ครั้งที่ ' + s.session + ' แก้ไขรายชื่อผู้จัดผ่านเว็บได้ถึง <strong>' + esc(s.orgDeadlineText) + '</strong> (' + days + ' วันก่อนวันจัด)'
      : 'ครั้งที่ ' + s.session + ' <strong>เลยกำหนดแก้ไขรายชื่อผู้จัดแล้ว</strong> (' + esc(s.orgDeadlineText) + ') กรุณากรอกรายชื่อผู้จัดให้ครบถ้วนในครั้งนี้ หลังส่งแล้วจะแก้ไขผ่านเว็บไม่ได้ หากจำเป็นต้องแก้ไขกรุณาติดต่อผู้ดูแลระบบ';
    box.hidden = false;
  }

  function renderSchedule() {
    $('#scheduleBody').innerHTML = state.schedule.map(s => {
      let who = '', title = '';
      if (s.status !== 'ว่าง') {
        who = '<span class="who">' + esc(s.presenterName || '') + '</span>' +
          (s.affiliation ? '<span class="aff">' + esc(s.affiliation) + '</span>' : '') +
          '<span class="reg">เขตสุขภาพที่ ' + s.region + '</span>';
        title = esc(s.title) + (s.attendFlag || s.attendOpen ? '<div class="attend-link no-print"><a class="btn primary small" href="attend.html?s=' + s.session + '">' + (s.attendOpen ? 'ลงทะเบียนเข้าร่วม (เปิดรับอยู่)' : 'ลิงก์เข้าร่วม Zoom / ลงทะเบียน') + '</a></div>' : '');
      } else if (s.reservedFor) {
        who = '<span class="chip reserved">สงวนให้เขตสุขภาพที่ ' + s.reservedFor + '</span>';
      } else {
        who = '<span class="chip free">ว่าง</span>';
      }
      return '<tr><td class="c-no" data-label="ลำดับ">' + s.session + '</td>' +
        '<td class="c-date" data-label="วันที่นำเสนอ">' + esc(dateShort(s)) + '<br><span class="time">เวลา ' + esc(s.time || '12.00 – 13.00 น.') + '</span></td>' +
        '<td data-label="ผู้นำเสนอ /สังกัด">' + who + '</td>' +
        '<td data-label="ชื่อเรื่อง Case Study">' + title + '</td>' +
        '<td class="c-dl no-print" data-label="รายชื่อผู้จัด">' + (s.status !== 'ว่าง'
          ? '<button type="button" class="btn ghost small dl-btn" data-session="' + s.session + '" aria-label="บันทึกไฟล์รายชื่อผู้จัด ครั้งที่ ' + s.session + '">' +
            '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4"/><polyline points="7 10 12 15 17 10"/><line x1="12" y1="15" x2="12" y2="3"/></svg>' +
            (state.orgDownloadNeedsKey ? '<svg aria-hidden="true" width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/></svg>' : '') +
            'Word</button>'
          : '<span class="muted">—</span>') + '</td></tr>';
    }).join('');
    $$('#scheduleBody .dl-btn').forEach(b => b.addEventListener('click', () => onDownloadSession(Number(b.dataset.session), b)));
    $('#printedAt').textContent = 'ข้อมูล ณ ' + new Date().toLocaleString('th-TH', { dateStyle: 'long', timeStyle: 'short' }) + ' น.';
  }

  function dateShort(s) {
    // "วันพฤหัสบดีที่ 28 มกราคม 2570" -> "28 มกราคม 2570"
    return String(s.dateText || '').replace(/^วัน\S*ที่\s*/, '');
  }

  // ==================== ไฟล์ภาพ ====================
  function readAsDataURL(blob) {
    return new Promise((ok, fail) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = fail; r.readAsDataURL(blob); });
  }
  function loadImage(src) {
    return new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('เปิดไฟล์ภาพไม่ได้')); i.src = src; });
  }

  async function processImage(file) {
    if (!/^image\/(jpeg|png|webp)$/.test(file.type)) throw new Error('"' + file.name + '" ไม่ใช่ไฟล์ JPG, PNG หรือ WEBP');
    if (file.size > 25 * 1024 * 1024) throw new Error('"' + file.name + '" ใหญ่เกิน 25 MB');
    const src = await readAsDataURL(file);
    const img = await loadImage(src);
    const scale = Math.min(1, MAX_SIDE / Math.max(img.naturalWidth, img.naturalHeight));
    const keepPng = file.type === 'image/png'; // โลโก้มักโปร่งใส
    let outType = keepPng ? 'image/png' : 'image/jpeg';
    let dataUrl;
    if (scale === 1 && file.size <= 2 * 1024 * 1024 && file.type !== 'image/webp') {
      dataUrl = src; outType = file.type;
    } else {
      const c = document.createElement('canvas');
      c.width = Math.round(img.naturalWidth * scale); c.height = Math.round(img.naturalHeight * scale);
      const ctx = c.getContext('2d');
      if (!keepPng) { ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height); }
      ctx.drawImage(img, 0, 0, c.width, c.height);
      dataUrl = c.toDataURL(outType, 0.86);
    }
    const data = dataUrl.split(',')[1];
    const size = Math.round(data.length * 0.75);
    if (size > MAX_UPLOAD) throw new Error('"' + file.name + '" ยังใหญ่เกินไปหลังย่อขนาด');
    const ext = outType === 'image/png' ? '.png' : '.jpg';
    return { name: file.name.replace(/\.[^.]+$/, '') + ext, mimeType: outType, data: data, size: size, previewUrl: dataUrl };
  }

  async function addFiles(list) {
    const max = (state && state.maxFiles) || 3;
    const incoming = Array.from(list);
    setErr('files', '');
    if (files.length + incoming.length > max) {
      setErr('files', 'แนบได้สูงสุด ' + max + ' ไฟล์');
      incoming.length = Math.max(0, max - files.length);
    }
    for (const f of incoming) {
      try { files.push(await processImage(f)); } catch (e) { setErr('files', e.message); }
    }
    renderPreviews();
  }

  function renderPreviews() {
    const max = (state && state.maxFiles) || 3;
    $('#previews').innerHTML = files.map((f, i) =>
      '<li><img src="' + f.previewUrl + '" alt="ภาพที่ ' + (i + 1) + ': ' + esc(f.name) + '">' +
      '<div class="meta">' + esc(f.name) + ' · ' + (f.size / 1024 / 1024).toFixed(2) + ' MB</div>' +
      '<button type="button" class="icon-btn" data-i="' + i + '" aria-label="ลบไฟล์ ' + esc(f.name) + '">' +
      '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg></button></li>'
    ).join('');
    $('#fileCount').textContent = files.length ? 'เลือกแล้ว ' + files.length + '/' + max + ' ไฟล์' : 'ยังไม่ได้เลือกไฟล์ (0/' + max + ')';
    $('#files').disabled = files.length >= max;
    $$('#previews .icon-btn').forEach(b => b.addEventListener('click', () => { files.splice(Number(b.dataset.i), 1); renderPreviews(); updateSummary(); }));
    updateSummary();
  }

  // ==================== ผู้จัด ====================
  function addOrgRow(listEl, data) {
    const max = (state && state.maxOrganizers) || 10;
    if ($$('.org-row', listEl).length >= max) return;
    const node = $('#orgTpl').content.firstElementChild.cloneNode(true);
    const uid = Math.random().toString(36).slice(2, 8);
    $$('input', node).forEach(inp => {
      inp.id = 'o-' + inp.dataset.k + '-' + uid;
      inp.previousElementSibling && (inp.previousElementSibling.htmlFor = inp.id);
      if (data && data[inp.dataset.k] != null) inp.value = data[inp.dataset.k];
      inp.addEventListener('blur', () => { if (inp.required) inp.setAttribute('aria-invalid', inp.value.trim() ? 'false' : 'true'); });
      inp.addEventListener('input', () => { if (inp.value.trim()) inp.removeAttribute('aria-invalid'); });
    });
    $('.remove', node).addEventListener('click', () => { node.remove(); renumber(listEl); });
    listEl.appendChild(node);
    renumber(listEl);
    return node;
  }

  function renumber(listEl) {
    const rows = $$('.org-row', listEl);
    rows.forEach((r, i) => {
      $('.org-no b', r).textContent = i + 1;
      $('.remove', r).disabled = rows.length === 1;
      $('.remove', r).setAttribute('aria-label', 'ลบผู้จัดลำดับที่ ' + (i + 1));
    });
    updateAddButtons();
    updateSummary();
  }

  function updateAddButtons() {
    const max = (state && state.maxOrganizers) || 10;
    $('#addOrg').disabled = $$('#orgList .org-row').length >= max;
    $('#editAddOrg').disabled = $$('#editOrgList .org-row').length >= max;
  }

  function collectOrgs(listEl) {
    return $$('.org-row', listEl).map(r => {
      const o = {};
      $$('input', r).forEach(i => { o[i.dataset.k] = i.value.trim(); });
      return o;
    });
  }

  function validateOrgs(listEl) {
    let firstBad = null;
    $$('.org-row', listEl).forEach(r => $$('input[required]', r).forEach(i => {
      const bad = !i.value.trim();
      i.setAttribute('aria-invalid', bad ? 'true' : 'false');
      if (bad && !firstBad) firstBad = i;
    }));
    return firstBad;
  }

  // ==================== ตรวจสอบฟอร์ม ====================
  function setErr(key, msg) {
    const el = $('#' + key + '-err');
    if (el) el.textContent = msg || '';
    const input = $('#' + key);
    if (input && input.tagName !== 'DIV') {
      if (msg) input.setAttribute('aria-invalid', 'true'); else input.removeAttribute('aria-invalid');
      if (msg) input.setAttribute('aria-describedby', key + '-err');
    }
  }

  const rules = {
    region: v => v ? '' : 'กรุณาเลือกเขตสุขภาพ',
    presenterName: v => v.trim() ? '' : 'กรุณากรอกชื่อ-นามสกุลผู้นำเสนอ',
    affiliation: v => v.trim() ? '' : 'กรุณากรอกสังกัด',
    title: v => v.trim() ? '' : 'กรุณากรอกชื่อเรื่อง',
    phone: v => /^0\d{8,9}$/.test(v.replace(/\D/g, '')) ? '' : 'กรอกเบอร์โทรศัพท์ 9–10 หลัก เช่น 0812345678',
    email: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'รูปแบบอีเมลไม่ถูกต้อง',
  };

  function validateAll() {
    const errors = [];
    let focusEl = null;
    Object.keys(rules).forEach(k => {
      const msg = rules[k]($('#' + k).value);
      setErr(k, msg);
      if (msg) { errors.push(msg); focusEl = focusEl || $('#' + k); }
    });
    if (!$('input[name="session"]:checked')) {
      const m = 'กรุณาเลือกวันที่ต้องการนำเสนอ';
      setErr('session', m); errors.push(m);
      focusEl = focusEl || $('input[name="session"]') || $('#region');
    }
    if (!files.length) { setErr('files', 'กรุณาแนบภาพอย่างน้อย 1 ไฟล์'); errors.push('กรุณาแนบภาพอย่างน้อย 1 ไฟล์'); focusEl = focusEl || $('#files'); }
    if (!$('#consent').checked) { setErr('consent', 'กรุณายืนยันการยินยอม'); errors.push('กรุณายืนยันการยินยอมให้ใช้ภาพ'); focusEl = focusEl || $('#consent'); }
    else setErr('consent', '');
    const badOrg = validateOrgs($('#orgList'));
    if (badOrg) { setErr('org', 'กรอกชื่อ-นามสกุล ตำแหน่ง และสังกัดของผู้จัดให้ครบ'); errors.push('กรอกข้อมูลผู้จัดให้ครบ'); focusEl = focusEl || badOrg; }
    else setErr('org', '');
    return { errors, focusEl };
  }

  function updateSummary() {
    const sess = $('input[name="session"]:checked');
    const s = sess && state ? state.schedule.find(x => x.session === Number(sess.value)) : null;
    const orgs = $$('#orgList .org-row').length;
    $('#summary').textContent = s
      ? 'ครั้งที่ ' + s.session + ' · ' + s.dateText + ' · ภาพ ' + files.length + ' ไฟล์ · ผู้จัด ' + orgs + ' คน'
      : 'กรอกข้อมูลให้ครบทั้ง 3 ส่วน';
  }

  // ==================== ส่งข้อมูล ====================
  async function onSubmit(ev) {
    ev.preventDefault();
    const { errors, focusEl } = validateAll();
    const box = $('#formErrors');
    if (errors.length) {
      box.innerHTML = '<strong>กรุณาตรวจสอบข้อมูล ' + errors.length + ' รายการ</strong><ul>' + errors.map(e => '<li>' + esc(e) + '</li>').join('') + '</ul>';
      box.hidden = false;
      (focusEl || box).focus();
      return;
    }
    box.hidden = true;
    const payload = {
      region: Number($('#region').value),
      session: Number($('input[name="session"]:checked').value),
      presenterName: $('#presenterName').value.trim(),
      affiliation: $('#affiliation').value.trim(),
      title: $('#title').value.trim(),
      phone: $('#phone').value.replace(/\D/g, ''),
      email: $('#email').value.trim(),
      consent: $('#consent').checked,
      files: files.map(f => ({ name: f.name, mimeType: f.mimeType, data: f.data })),
      organizers: collectOrgs($('#orgList')),
    };
    busy(true, 'กำลังส่งข้อมูลและอัปโหลดภาพ… อาจใช้เวลาสักครู่');
    try {
      const res = await apiPost('register', payload);
      if (!res.ok) {
        box.innerHTML = '<strong>ส่งข้อมูลไม่สำเร็จ</strong><p style="margin:4px 0 0">' + esc(res.error) + '</p>';
        box.hidden = false; box.focus();
        if (res.code === 'TAKEN' || res.code === 'REGION_TAKEN') { state = await apiGet(); renderRegions(); renderMonths(); renderSchedule(); }
        return;
      }
      showSuccess(res.data, payload);
    } catch (e) {
      box.innerHTML = '<strong>เชื่อมต่อระบบไม่สำเร็จ</strong><p style="margin:4px 0 0">กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>';
      box.hidden = false; box.focus();
    } finally { busy(false); }
  }

  function showSuccess(d, payload) {
    $('#regForm').hidden = true;
    $('#successText').textContent = 'เขตสุขภาพที่ ' + d.region + ' นำเสนอครั้งที่ ' + d.session + ' ' + d.dateText + ' เวลา ' + (d.time || '12.00 – 13.00 น.');
    $('#refCode').textContent = d.ref;
    $('#successWarn').hidden = !d.warning; $('#successWarn').textContent = d.warning || '';
    $('#success').hidden = false; $('#success').focus();
    window.scrollTo({ top: 0, behavior: 'smooth' });
    try { localStorage.setItem('cs2570_last', JSON.stringify({ ref: d.ref, phone: payload.phone })); } catch (e) { /* ignore */ }
    apiGet().then(s => { state = s; renderRegions(); renderSchedule(); });
  }

  function resetForm() {
    $('#regForm').reset(); files = []; renderPreviews();
    $('#orgList').innerHTML = ''; addOrgRow($('#orgList'));
    $('#formErrors').hidden = true; $('#success').hidden = true; $('#regForm').hidden = !state.open;
    renderMonths(); updateSummary(); window.scrollTo({ top: 0 });
  }

  // ==================== แก้ไขผู้จัด ====================
  async function onLookup(ev) {
    ev.preventDefault();
    const ref = $('#lkRef').value.trim().toUpperCase(), phone = $('#lkPhone').value.replace(/\D/g, '');
    $('#lookup-err').textContent = '';
    if (!ref || !phone) { $('#lookup-err').textContent = 'กรุณากรอกรหัสอ้างอิงและเบอร์โทรศัพท์'; return; }
    busy(true, 'กำลังค้นหา…');
    try {
      const res = await apiPost('lookup', { ref, phone });
      if (!res.ok) { $('#lookup-err').textContent = res.error; $('#editForm').hidden = true; $('#imgEdit').hidden = true; return; }
      const d = res.data; editing = { ref: d.ref, phone };
      $('#editInfo').innerHTML = '<p><strong>' + esc(d.ref) + '</strong> · สถานะ: ' + esc(d.status) + '</p>' +
        '<p>ครั้งที่ ' + d.session + ' · ' + esc(d.dateText) + ' · เขตสุขภาพที่ ' + d.region + '</p>' +
        '<p>' + esc(d.presenterName) + ' (' + esc(d.affiliation) + ') — ' + esc(d.title) + '</p>';
      const list = $('#editOrgList'); list.innerHTML = '';
      (d.organizers.length ? d.organizers : [null]).forEach(o => addOrgRow(list, o));
      editing.editable = d.editable !== false;
      const dlBox = $('#editDeadline');
      dlBox.className = 'notice deadline' + (editing.editable ? '' : ' late');
      dlBox.innerHTML = d.deadlineText
        ? (editing.editable
          ? 'แก้ไขรายชื่อผู้จัดได้ถึง <strong>' + esc(d.deadlineText) + '</strong> (' + (d.editDays || 60) + ' วันก่อนวันจัด เพื่อขอรับรองหน่วยคะแนนจากสภาวิชาชีพฯ)'
          : '<strong>เลยกำหนดแก้ไขรายชื่อผู้จัดแล้ว</strong> (สิ้นสุด' + esc(d.deadlineText) + ') ดูและบันทึกไฟล์ได้อย่างเดียว หากจำเป็นต้องแก้ไขกรุณาติดต่อผู้ดูแลระบบ')
        : '';
      dlBox.hidden = !d.deadlineText;
      setEditLocked(!editing.editable);
      setupImageEditor(d);
      $('#editStatus').textContent = ''; $('#edit-err').textContent = '';
      $('#editForm').hidden = false;
      $('#editForm input').focus();
    } catch (e) { $('#lookup-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ กรุณาลองอีกครั้ง'; }
    finally { busy(false); }
  }

  function setEditLocked(locked) {
    $$('#editOrgList input').forEach(i => { i.readOnly = locked; });
    $$('#editOrgList .remove').forEach(b => { b.hidden = locked; });
    $('#editAddOrg').hidden = locked;
    $('#saveEdit').hidden = locked;
  }

  async function onSaveEdit(ev) {
    ev.preventDefault();
    if (!editing || editing.editable === false) return;
    const bad = validateOrgs($('#editOrgList'));
    if (bad) { $('#edit-err').textContent = 'กรอกชื่อ-นามสกุล ตำแหน่ง และสังกัดของผู้จัดให้ครบ'; bad.focus(); return; }
    $('#edit-err').textContent = '';
    busy(true, 'กำลังบันทึก…');
    try {
      const res = await apiPost('updateOrganizers', { ref: editing.ref, phone: editing.phone, organizers: collectOrgs($('#editOrgList')) });
      if (!res.ok) { $('#edit-err').textContent = res.error; if (res.code === 'DEADLINE') { editing.editable = false; setEditLocked(true); } return; }
      $('#editStatus').textContent = 'บันทึกแล้ว ' + res.data.count + ' คน เมื่อ ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';
    } catch (e) { $('#edit-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ กรุณาลองอีกครั้ง'; }
    finally { busy(false); }
  }

  // ==================== UI ทั่วไป ====================
  function saveBase64File(file) {
    const bin = atob(file.data), bytes = new Uint8Array(bin.length);
    for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
    const url = URL.createObjectURL(new Blob([bytes], { type: file.mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const a = document.createElement('a'); a.href = url; a.download = file.name; document.body.appendChild(a); a.click(); a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  }

  async function onDownloadSession(session, btn) {
    let key = '';
    try { key = sessionStorage.getItem('cs2570_dlkey') || ''; } catch (e) { /* ignore */ }
    if (state.orgDownloadNeedsKey && !key) {
      key = window.prompt('กรอกรหัสดาวน์โหลดรายชื่อผู้จัด') || '';
      if (!key) return;
    }
    busy(true, 'กำลังสร้างไฟล์รายชื่อผู้จัด ครั้งที่ ' + session + '…');
    try {
      let res = await apiPost('sessionOrganizerFile', { session, key });
      if (!res.ok && res.code === 'KEY_REQUIRED') {
        try { sessionStorage.removeItem('cs2570_dlkey'); } catch (e) { /* ignore */ }
        busy(false);
        key = window.prompt(res.error + ' — กรอกรหัสดาวน์โหลดอีกครั้ง') || '';
        if (!key) return;
        busy(true, 'กำลังสร้างไฟล์รายชื่อผู้จัด ครั้งที่ ' + session + '…');
        res = await apiPost('sessionOrganizerFile', { session, key });
      }
      if (!res.ok) { alertSchedule(res.error); return; }
      try { if (key) sessionStorage.setItem('cs2570_dlkey', key); } catch (e) { /* ignore */ }
      saveBase64File(res.data);
      alertSchedule('บันทึกไฟล์ ' + res.data.name + ' แล้ว', true);
    } catch (e) { alertSchedule('สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง'); }
    finally { busy(false); if (btn) btn.focus(); }
  }

  function alertSchedule(msg, ok) {
    const el = $('#schedMsg');
    el.className = 'notice ' + (ok ? 'deadline' : 'error') + ' no-print';
    el.textContent = msg; el.hidden = false;
  }

  async function onDownloadOrg() {
    if (!editing) return;
    $('#edit-err').textContent = '';
    busy(true, 'กำลังสร้างไฟล์รายชื่อผู้จัด…');
    try {
      const res = await apiPost('organizerFile', { ref: editing.ref, phone: editing.phone });
      if (!res.ok) { $('#edit-err').textContent = res.error; return; }
      saveBase64File(res.data);
      $('#editStatus').textContent = 'บันทึกไฟล์ ' + res.data.name + ' แล้ว';
    } catch (e) { $('#edit-err').textContent = 'สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง'; }
    finally { busy(false); }
  }

  // ==================== แก้ไขภาพประกอบ ====================
  function setupImageEditor(d) {
    imgState = { original: d.images || [], kept: (d.images || []).map(i => i.id), added: [], editable: d.imageEditable !== false, max: d.maxFiles || 3 };
    const box = $('#imgDeadline');
    if (d.imageDeadlineText) {
      box.className = 'notice deadline' + (imgState.editable ? '' : ' late');
      box.innerHTML = imgState.editable
        ? 'เปลี่ยนภาพประกอบได้ถึง <strong>' + esc(d.imageDeadlineText) + '</strong>'
        : '<strong>เลยกำหนดเปลี่ยนภาพประกอบแล้ว</strong> (สิ้นสุด' + esc(d.imageDeadlineText) + ') หากจำเป็นต้องเปลี่ยนภาพ กรุณาติดต่อผู้ดูแลระบบ';
      box.hidden = false;
    } else box.hidden = true;
    $('#imgStatus').textContent = ''; $('#img-err').textContent = '';
    $('#imgEdit').hidden = false;
    renderImgEditor();
  }

  function renderImgEditor() {
    const ed = imgState.editable;
    const kept = imgState.original.filter(i => imgState.kept.indexOf(i.id) > -1);
    const removed = imgState.original.filter(i => imgState.kept.indexOf(i.id) < 0);
    const total = kept.length + imgState.added.length;
    const xIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>';
    const undoIcon = '<svg aria-hidden="true" width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg>';
    const thumb = (src, alt) => src ? '<img src="' + src + '" alt="' + esc(alt) + '">' : '<div class="noimg">ไม่มีภาพย่อ</div>';
    $('#imgList').innerHTML =
      kept.map(i => '<li><a href="' + esc(i.url) + '" target="_blank" rel="noopener">' + thumb(i.thumb, i.name) + '</a>' +
        '<div class="meta"><span class="badge">ภาพเดิม</span> ' + esc(i.name) + '</div>' +
        (ed ? '<button type="button" class="icon-btn" data-act="remove" data-id="' + esc(i.id) + '" aria-label="ลบภาพ ' + esc(i.name) + '">' + xIcon + '</button>' : '') + '</li>').join('') +
      imgState.added.map((f, n) => '<li>' + thumb(f.previewUrl, f.name) +
        '<div class="meta"><span class="badge new">ภาพใหม่</span> ' + esc(f.name) + '</div>' +
        '<button type="button" class="icon-btn" data-act="drop" data-n="' + n + '" aria-label="ไม่ใช้ภาพใหม่ ' + esc(f.name) + '">' + xIcon + '</button></li>').join('') +
      removed.map(i => '<li class="removed">' + thumb(i.thumb, i.name) +
        '<div class="meta"><span class="badge del">จะถูกลบ</span> ' + esc(i.name) + '</div>' +
        '<button type="button" class="icon-btn undo" data-act="undo" data-id="' + esc(i.id) + '" aria-label="เก็บภาพ ' + esc(i.name) + ' ไว้">' + undoIcon + '</button></li>').join('');
    $$('#imgList [data-act]').forEach(b => b.addEventListener('click', () => {
      const act = b.dataset.act;
      if (act === 'remove') imgState.kept = imgState.kept.filter(id => id !== b.dataset.id);
      if (act === 'undo') {
        if (imgState.kept.length + imgState.added.length >= imgState.max) { $('#img-err').textContent = 'มีภาพครบ ' + imgState.max + ' ไฟล์แล้ว ลบภาพอื่นก่อน'; return; }
        imgState.kept.push(b.dataset.id);
      }
      if (act === 'drop') imgState.added.splice(Number(b.dataset.n), 1);
      $('#img-err').textContent = '';
      renderImgEditor();
    }));
    $('#imgCount').textContent = 'ภาพทั้งหมด ' + total + '/' + imgState.max + ' ไฟล์';
    $('#imgDrop').hidden = !ed;
    $('#imgFiles').disabled = !ed || total >= imgState.max;
    const changed = removed.length > 0 || imgState.added.length > 0;
    $('#imgSave').hidden = !ed; $('#imgReset').hidden = !ed;
    $('#imgSave').disabled = !changed; $('#imgReset').disabled = !changed;
  }

  async function addImgFiles(list) {
    if (!imgState.editable) return;
    $('#img-err').textContent = '';
    for (const f of Array.from(list)) {
      if (imgState.kept.length + imgState.added.length >= imgState.max) { $('#img-err').textContent = 'มีภาพได้สูงสุด ' + imgState.max + ' ไฟล์ ลบภาพเดิมก่อนเพิ่มภาพใหม่'; break; }
      try { imgState.added.push(await processImage(f)); } catch (e) { $('#img-err').textContent = e.message; }
    }
    renderImgEditor();
  }

  async function onSaveImages() {
    if (!editing || !imgState.editable) return;
    if (imgState.kept.length + imgState.added.length < 1) { $('#img-err').textContent = 'ต้องมีภาพอย่างน้อย 1 ไฟล์'; return; }
    busy(true, 'กำลังบันทึกภาพ…');
    try {
      const res = await apiPost('updateFiles', { ref: editing.ref, phone: editing.phone, keepIds: imgState.kept,
        files: imgState.added.map(f => ({ name: f.name, mimeType: f.mimeType, data: f.data })) });
      if (!res.ok) {
        $('#img-err').textContent = res.error;
        if (res.code === 'DEADLINE') { imgState.editable = false; renderImgEditor(); }
        return;
      }
      imgState.original = res.data.images; imgState.kept = res.data.images.map(i => i.id); imgState.added = [];
      renderImgEditor();
      $('#imgStatus').textContent = 'บันทึกภาพแล้ว ' + res.data.images.length + ' ไฟล์ เมื่อ ' + new Date().toLocaleTimeString('th-TH', { hour: '2-digit', minute: '2-digit' }) + ' น.';
    } catch (e) { $('#img-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ กรุณาลองอีกครั้ง'; }
    finally { busy(false); }
  }

  // ==================== หน้าต่างข้อมูลโครงการ ====================
  function setupInfoDialog() {
    const dlg = $('#infoDialog');
    let opener = null;
    function open() {
      opener = document.activeElement;
      if (typeof dlg.showModal === 'function') dlg.showModal(); else dlg.setAttribute('open', '');
      $('#infoOk').focus();
    }
    dlg.addEventListener('close', () => {
      try { localStorage.setItem('cs2570_hideInfo', $('#hideInfo').checked ? '1' : ''); } catch (e) { /* ignore */ }
      if (opener && opener.focus) opener.focus();
      if (dlg.returnValue === 'ok') { $('#tab-register').click(); setTimeout(() => $('#region').focus(), 50); }
    });
    dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close('close'); }); // คลิกพื้นหลังเพื่อปิด
    $('#openInfo').addEventListener('click', open);
    let hide = false;
    try { hide = localStorage.getItem('cs2570_hideInfo') === '1'; } catch (e) { /* ignore */ }
    $('#hideInfo').checked = hide;
    const onRegisterTab = !location.hash || location.hash === '#register';
    if (!hide && onRegisterTab) open();
  }

  function busy(on, text) {
    $('#overlay').hidden = !on;
    if (text) $('#overlayText').textContent = text;
    $$('button[type="submit"]').forEach(b => { b.disabled = on; });
  }

  function esc(s) {
    return String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  }

  function setupTabs() {
    const tabs = $$('[role="tab"]');
    function select(t) {
      tabs.forEach(x => {
        const on = x === t;
        x.setAttribute('aria-selected', on); x.tabIndex = on ? 0 : -1;
        $('#' + x.getAttribute('aria-controls')).hidden = !on;
      });
      history.replaceState(null, '', '#' + t.id.replace('tab-', ''));
    }
    tabs.forEach((t, i) => {
      t.addEventListener('click', () => select(t));
      t.addEventListener('keydown', e => {
        const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
        if (d) { const n = tabs[(i + d + tabs.length) % tabs.length]; n.focus(); select(n); }
      });
    });
    const initial = $('#tab-' + location.hash.slice(1));
    if (initial) select(initial);
  }

  function setupDropzone() {
    const dz = $('#dropzone');
    ['dragenter', 'dragover'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => dz.addEventListener(ev, e => { e.preventDefault(); dz.classList.remove('drag'); }));
    dz.addEventListener('drop', e => addFiles(e.dataTransfer.files));
    $('#files').addEventListener('change', e => { addFiles(e.target.files); e.target.value = ''; });
  }

  function init() {
    setupTabs();
    setupDropzone();
    setupInfoDialog();
    $('#printSchedule').addEventListener('click', () => window.print());
    $('#reloadSchedule').addEventListener('click', load);
    $('#downloadOrg').addEventListener('click', onDownloadOrg);
    $('#imgSave').addEventListener('click', onSaveImages);
    $('#imgReset').addEventListener('click', () => { imgState.kept = imgState.original.map(i => i.id); imgState.added = []; $('#img-err').textContent = ''; renderImgEditor(); });
    $('#imgFiles').addEventListener('change', e => { addImgFiles(e.target.files); e.target.value = ''; });
    const idz = $('#imgDrop');
    ['dragenter', 'dragover'].forEach(ev => idz.addEventListener(ev, e => { e.preventDefault(); idz.classList.add('drag'); }));
    ['dragleave', 'drop'].forEach(ev => idz.addEventListener(ev, e => { e.preventDefault(); idz.classList.remove('drag'); }));
    idz.addEventListener('drop', e => addImgFiles(e.dataTransfer.files));
    addOrgRow($('#orgList'));
    $('#addOrg').addEventListener('click', () => { const r = addOrgRow($('#orgList')); r && $('input', r).focus(); });
    $('#editAddOrg').addEventListener('click', () => { const r = addOrgRow($('#editOrgList')); r && $('input', r).focus(); });
    $('#region').addEventListener('change', () => { setErr('region', rules.region($('#region').value)); renderMonths(); updateSummary(); });
    Object.keys(rules).filter(k => k !== 'region').forEach(k => {
      $('#' + k).addEventListener('blur', () => setErr(k, rules[k]($('#' + k).value)));
      $('#' + k).addEventListener('input', () => { if ($('#' + k).getAttribute('aria-invalid')) setErr(k, rules[k]($('#' + k).value)); });
    });
    $('#consent').addEventListener('change', () => setErr('consent', ''));
    $('#regForm').addEventListener('submit', onSubmit);
    $('#lookupForm').addEventListener('submit', onLookup);
    $('#editForm').addEventListener('submit', onSaveEdit);
    $('#newReg').addEventListener('click', resetForm);
    $('#copyRef').addEventListener('click', async () => {
      try { await navigator.clipboard.writeText($('#refCode').textContent); $('#copyRef').textContent = 'คัดลอกแล้ว'; } catch (e) { /* ignore */ }
    });
    try {
      const last = JSON.parse(localStorage.getItem('cs2570_last') || 'null');
      if (last) { $('#lkRef').value = last.ref; $('#lkPhone').value = last.phone; }
    } catch (e) { /* ignore */ }
    load();
  }

  // ==================== โหมดตัวอย่าง (ยังไม่ตั้งค่า API_URL) ====================
  function demoState() {
    if (window.__demo) return Promise.resolve(JSON.parse(JSON.stringify(window.__demo)));
    const days = [28, 25, 25, 22, 27, 24, 22, 26, 23, 28, 25, 23];
    window.__demo = {
      title: 'แจ้งความประสงค์นำเสนอ Case Study ประจำเดือน ปี 2570', open: true, oneRegionOnce: true,
      maxOrganizers: 10, maxFiles: 3, orgEditDays: 60, takenRegions: [6],
      schedule: days.map((d, i) => ({
        session: i + 1, month: i + 1, iso: '', dateText: 'วันพฤหัสบดีที่ ' + d + ' ' + THAI_MONTHS[i] + ' 2570', time: '12.00 – 13.00 น.',
        reservedFor: i === 0 ? 4 : null,
        orgDeadline: 'x', orgEditable: i !== 0, orgDeadlineText: i === 0 ? 'วันอาทิตย์ที่ 29 พฤศจิกายน 2569' : 'ตัวอย่าง 60 วันก่อนจัด',
        status: i === 2 ? 'จองแล้ว' : 'ว่าง', attendOpen: i === 2, region: i === 2 ? 6 : null,
        presenterName: i === 2 ? 'นางสาวตัวอย่าง ทดสอบ' : '', affiliation: i === 2 ? 'โรงพยาบาลตัวอย่าง (ข้อมูลจำลอง)' : '', title: i === 2 ? 'ตัวอย่างชื่อเรื่อง' : '',
      })),
    };
    return demoState();
  }
  function demoPost(action, data) {
    return new Promise(ok => setTimeout(() => {
      if (action === 'register') {
        const s = window.__demo.schedule[data.session - 1];
        s.status = 'จองแล้ว'; s.region = data.region; s.presenterName = data.presenterName; s.affiliation = data.affiliation; s.title = data.title;
        window.__demo.takenRegions.push(data.region);
        ok({ ok: true, data: { ref: 'CS70' + String(data.session).padStart(2, '0') + '-R' + String(data.region).padStart(2, '0') + '-DEMO', session: data.session, dateText: s.dateText, time: s.time, region: data.region } });
      } else if (action === 'lookup') {
        const px = 'data:image/svg+xml;utf8,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="320" height="240"><rect width="100%" height="100%" fill="#CDE9E4"/><text x="50%" y="52%" font-size="22" text-anchor="middle" fill="#0F766E">ภาพตัวอย่าง</text></svg>');
        ok({ ok: true, data: { ref: data.ref, session: 2, dateText: 'วันพฤหัสบดีที่ 25 กุมภาพันธ์ 2570', region: 5, editable: true, deadlineText: 'วันอาทิตย์ที่ 27 ธันวาคม 2569', editDays: 60,
          presenterName: 'ผู้นำเสนอตัวอย่าง', affiliation: 'โรงพยาบาลตัวอย่าง', title: 'เรื่องตัวอย่าง', status: 'รอตรวจสอบ',
          organizers: [{ name: 'ผู้จัด ตัวอย่าง', position: 'นักสังคมสงเคราะห์', affiliation: 'รพ.ตัวอย่าง', license: '12345' }],
          images: [{ id: 'a', name: '1_ภาพผู้นำเสนอ.jpg', url: '#', thumb: px }, { id: 'b', name: '2_โลโก้.png', url: '#', thumb: px }],
          maxFiles: 3, imageEditable: true, imageDeadlineText: 'วันพฤหัสบดีที่ 18 กุมภาพันธ์ 2570' } });
      } else if (action === 'sessionOrganizerFile') {
        ok({ ok: false, error: 'โหมดตัวอย่าง: ดาวน์โหลดไฟล์ได้เมื่อเชื่อมต่อระบบจริงแล้ว' });
      } else if (action === 'updateFiles') {
        ok({ ok: true, data: { images: data.keepIds.map(id => ({ id, name: 'ภาพเดิม ' + id, url: '#', thumb: '' })).concat(data.files.map((f, i) => ({ id: 'n' + i, name: f.name, url: '#', thumb: '' }))) } });
      } else ok({ ok: false, error: 'โหมดตัวอย่างไม่รองรับคำสั่งนี้' });
    }, 700));
  }

  document.addEventListener('DOMContentLoaded', init);
})();
