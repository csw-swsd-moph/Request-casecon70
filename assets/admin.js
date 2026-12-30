(function () {
  'use strict';
  const API_URL = ((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL;
  const $ = s => document.querySelector(s);
  const $$ = s => Array.from(document.querySelectorAll(s));
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const BASE = location.href.replace(/[^/]*([?#].*)?$/, '');

  let key = '';
  let sessions = [];
  let current = null; // {session, attendees}

  // ---------- API ----------
  async function admin(op, extra) {
    if (DEMO) return demo(op, extra || {});
    const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ action: 'admin', data: Object.assign({ key, op }, extra || {}) }) });
    return r.json();
  }
  function busy(on, t) { $('#overlay').hidden = !on; if (t) $('#overlayText').textContent = t; }
  let msgTimer = null;
  function msg(text, ok) {
    const m = $('#ovMsg'); m.className = 'notice ' + (ok ? 'deadline' : 'error'); m.textContent = text; m.hidden = false;
    clearTimeout(msgTimer);
    if (ok) msgTimer = setTimeout(() => { m.hidden = true; }, 5000); // ข้อความสำเร็จหายเองใน 5 วินาที
  }
  const linkOf = s => BASE + 'attend.html?s=' + s;
  const maskNid = n => n === '-' ? '-' : (n.length === 13 ? 'x-xxxx-xxxxx-' + n.slice(10, 12) + '-' + n.slice(12) : n);
  const fmtNid = n => n === '-' ? '-' : (n.length === 13 ? [n[0], n.slice(1, 5), n.slice(5, 10), n.slice(10, 12), n[12]].join('-') : n);
  const shortDate = t => String(t || '').replace(/^วัน\S*ที่\s*/, '');

  // ---------- login ----------
  async function login(e) {
    if (e) e.preventDefault();
    key = $('#key').value || key;
    $('#login-err').textContent = '';
    if (!key) { $('#login-err').textContent = 'กรุณากรอกรหัสผู้ดูแลระบบ'; return; }
    busy(true, 'กำลังตรวจสอบ…');
    try {
      const res = await admin('overview');
      if (!res.ok) { $('#login-err').textContent = res.error; key = ''; try { sessionStorage.removeItem('cs2570_admin'); } catch (x) { /* */ } return; }
      try { sessionStorage.setItem('cs2570_admin', key); } catch (x) { /* */ }
      sessions = res.data.sessions;
      $('#loginForm').hidden = true; $('#overview').hidden = false; $('#logout').hidden = false;
      renderOverview();
    } catch (x) { $('#login-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ'; }
    finally { busy(false); }
  }

  async function refresh() {
    busy(true, 'กำลังโหลด…');
    try { const res = await admin('overview'); if (res.ok) { sessions = res.data.sessions; renderOverview(); } else msg(res.error); }
    catch (x) { msg('เชื่อมต่อระบบไม่สำเร็จ'); } finally { busy(false); }
  }

  // ---------- overview ----------
  function renderOverview() {
    $('#ovBody').innerHTML = sessions.map(s => {
      const state = { open: '<span class="chip free">กำลังเปิดรับ</span>', before: '<span class="chip reserved">เผยแพร่แล้ว · รอเวลา</span>', after: '<span class="chip">หมดเวลาแล้ว</span>', off: '<span class="chip">ยังไม่เผยแพร่</span>' }[s.phase || (s.open ? 'open' : 'off')];
      const toggle = s.past ? '' :
        '<label class="switch"><input type="checkbox" data-open="' + s.session + '"' + (s.flag ? ' checked' : '') + '><span class="slider" aria-hidden="true"></span><span class="sr-only">เปิดลิงก์ลงทะเบียนครั้งที่ ' + s.session + '</span></label>';
      return '<tr><td class="c-no" data-label="ครั้งที่">' + s.session + '</td>' +
        '<td class="c-date" data-label="วันที่จัด">' + esc(shortDate(s.dateText)) + '</td>' +
        '<td data-label="ผู้นำเสนอ / เรื่อง">' + (s.presenterName ? '<span class="who">' + esc(s.presenterName) + '</span><span class="aff">' + esc(s.affiliation) + '</span>' + (s.title ? '<span class="reg">' + esc(s.title) + '</span>' : '') : '<span class="muted">ยังไม่มีผู้ลงทะเบียนนำเสนอ</span>') + '</td>' +
        '<td class="c-st" data-label="ลิงก์ลงทะเบียน"><div class="st-wrap">' + toggle + state + '</div>' + (s.windowText ? '<span class="muted small-t">ฟอร์มเปิด ' + esc(s.windowText.replace(/^.*เวลา\s*/, '')) + '</span>' : '') + '</td>' +
        '<td class="c-cnt" data-label="ผู้ลงทะเบียน"><b>' + s.count + '</b> คน<br><span class="muted small-t">ขอรับคะแนน ' + s.cpd + '</span></td>' +
        '<td class="c-act" data-label="จัดการ"><div class="act-wrap">' +
          '<button type="button" class="btn ghost small" data-qr="' + s.session + '">ลิงก์ / QR</button>' +
          '<button type="button" class="btn ghost small' + (s.zoom && (s.zoom.url || s.zoom.id) ? ' has-zoom' : '') + '" data-zoom="' + s.session + '">Zoom' + (s.zoom && (s.zoom.url || s.zoom.id) ? ' ✓' : '') + '</button>' +
          '<button type="button" class="btn ghost small" data-org="' + s.session + '"' + (s.presenterName ? '' : ' disabled title="ยังไม่มีผู้ลงทะเบียนนำเสนอ"') + '>รายชื่อผู้จัด (Word)</button>' +
          '<button type="button" class="btn ghost small" data-view="' + s.session + '"' + (s.count ? '' : ' disabled') + '>สรุปรายชื่อ</button>' +
          '<button type="button" class="btn primary small" data-xls="' + s.session + '"' + (s.count ? '' : ' disabled') + '>Excel</button>' +
        '</div></td></tr>';
    }).join('');
    $$('[data-open]').forEach(cb => cb.addEventListener('change', () => setOpen(Number(cb.dataset.open), cb.checked, cb)));
    $$('[data-zoom]').forEach(b => b.addEventListener('click', () => openZoom(Number(b.dataset.zoom))));
    $$('[data-qr]').forEach(b => b.addEventListener('click', () => showQr(Number(b.dataset.qr))));
    $$('[data-org]').forEach(b => b.addEventListener('click', () => downloadOrganizers(Number(b.dataset.org), b)));
    $$('[data-view]').forEach(b => b.addEventListener('click', () => openDetail(Number(b.dataset.view))));
    $$('[data-xls]').forEach(b => b.addEventListener('click', () => downloadSession(Number(b.dataset.xls))));
  }

  async function setOpen(session, open, cb) {
    cb.disabled = true;
    try {
      const res = await admin('setOpen', { session, open });
      if (!res.ok) { cb.checked = !open; msg(res.error); return; }
      await refresh();
      msg((open ? 'เปิด' : 'ปิด') + 'ลิงก์ลงทะเบียนเข้าร่วมครั้งที่ ' + session + ' แล้ว', true);
      if (open) showQr(session);
    } catch (x) { cb.checked = !open; msg('เชื่อมต่อระบบไม่สำเร็จ'); } finally { cb.disabled = false; }
  }

  function drawQr(box, url, size) {
    box.innerHTML = '';
    if (!window.qrcode) { box.textContent = 'โหลดตัวสร้าง QR Code ไม่สำเร็จ'; return null; }
    const q = window.qrcode(0, 'M'); q.addData(url); q.make();
    const n = q.getModuleCount(), cell = Math.max(2, Math.floor(size / (n + 2))), c = document.createElement('canvas');
    c.width = c.height = cell * (n + 2);
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height); x.fillStyle = '#0F2942';
    for (let r = 0; r < n; r++) for (let k = 0; k < n; k++) if (q.isDark(r, k)) x.fillRect((k + 1) * cell, (r + 1) * cell, cell, cell);
    c.setAttribute('role', 'img'); c.setAttribute('aria-label', 'QR Code ' + url);
    box.appendChild(c); return c;
  }

  function saveQrPng(src, line1, line2, file) {
    const pad = 32, size = 280, c = document.createElement('canvas');
    c.width = size + pad * 2; c.height = size + pad * 2 + 60;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.imageSmoothingEnabled = false; x.drawImage(src, pad, pad, size, size);
    x.fillStyle = '#0F2942'; x.textAlign = 'center'; x.font = 'bold 18px "Noto Sans Thai", sans-serif';
    x.fillText(line1, c.width / 2, size + pad + 30);
    x.font = '15px "Noto Sans Thai", sans-serif'; x.fillText(line2, c.width / 2, size + pad + 54);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = file; a.click();
  }

  // ---------- Zoom ----------
  let zSession = null;
  function openZoom(session) {
    zSession = session;
    const s = sessions.find(x => x.session === session); const z = s.zoom || {};
    $('#zTitle').textContent = 'ครั้งที่ ' + session + ' · ' + shortDate(s.dateText);
    $('#zUrl').value = z.url || ''; $('#zId').value = z.id || ''; $('#zPass').value = z.pass || '';
    $('#z-err').textContent = '';
    updateZoomQr();
    $('#zoomDialog').showModal(); $('#zUrl').focus();
  }
  function updateZoomQr() {
    const url = $('#zUrl').value.replace(/\s+/g, '');
    const ok = /^https:\/\/([\w-]+\.)*zoom\.(us|com)\//i.test(url);
    $('#zQrWrap').hidden = !ok;
    if (ok) drawQr($('#zQrBox'), url, 200);
  }
  async function saveZoom(e) {
    e.preventDefault();
    const url = $('#zUrl').value.replace(/\s+/g, '');
    if (url && !/^https:\/\/([\w-]+\.)*zoom\.(us|com)\//i.test(url)) { $('#z-err').textContent = 'ลิงก์ Zoom ต้องขึ้นต้นด้วย https://zoom.us/'; $('#zUrl').focus(); return; }
    $('#zSave').disabled = true;
    try {
      const res = await admin('setZoom', { session: zSession, zoom: { url, id: $('#zId').value.trim(), pass: $('#zPass').value.trim() } });
      if (!res.ok) { $('#z-err').textContent = res.error; return; }
      sessions.find(x => x.session === zSession).zoom = res.data.zoom;
      $('#zoomDialog').close(); renderOverview();
      msg('บันทึกข้อมูล Zoom ครั้งที่ ' + zSession + ' แล้ว', true);
    } catch (x) { $('#z-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ'; }
    finally { $('#zSave').disabled = false; }
  }

  // ---------- QR ----------
  let qrSession = null;
  function showQr(session) {
    qrSession = session;
    const s = sessions.find(x => x.session === session);
    const url = linkOf(session);
    $('#qrTitle').textContent = 'ครั้งที่ ' + session + ' · ' + shortDate(s.dateText);
    $('#qrUrl').textContent = url;
    $('#qrState').textContent = s.open ? 'ลิงก์เปิดรับลงทะเบียนอยู่' : 'ลิงก์ยังปิดอยู่ ผู้เปิดลิงก์จะเห็นข้อความว่าปิดรับลงทะเบียน';
    const box = $('#qrBox'); box.innerHTML = '';
    drawQr(box, url, 240);
    $('#qrDialog').showModal();
  }
  function qrPng() {
    const src = $('#qrBox canvas');
    if (!src) return;
    const pad = 32, size = 240, c = document.createElement('canvas');
    c.width = size + pad * 2; c.height = size + pad * 2 + 56;
    const x = c.getContext('2d');
    x.fillStyle = '#fff'; x.fillRect(0, 0, c.width, c.height);
    x.drawImage(src, pad, pad, size, size);
    x.fillStyle = '#0F2942'; x.textAlign = 'center'; x.font = 'bold 18px "Noto Sans Thai", sans-serif';
    x.fillText('ลงทะเบียนเข้าร่วม Case Study ครั้งที่ ' + qrSession, c.width / 2, size + pad + 28);
    x.font = '15px "Noto Sans Thai", sans-serif';
    x.fillText(shortDate(sessions.find(s => s.session === qrSession).dateText), c.width / 2, size + pad + 52);
    const a = document.createElement('a'); a.href = c.toDataURL('image/png'); a.download = 'QR_ลงทะเบียนเข้าร่วม_ครั้งที่_' + String(qrSession).padStart(2, '0') + '.png'; a.click();
  }

  // ---------- detail ----------
  async function fetchAttendees(session) {
    busy(true, 'กำลังโหลดรายชื่อ…');
    try { const res = await admin('attendees', { session }); if (!res.ok) { msg(res.error); return null; } return res.data.attendees; }
    catch (x) { msg('เชื่อมต่อระบบไม่สำเร็จ'); return null; } finally { busy(false); }
  }

  async function openDetail(session) {
    const list = await fetchAttendees(session);
    if (!list) return;
    current = { session, attendees: list };
    const s = sessions.find(x => x.session === session);
    $('#dtTitle').textContent = 'สรุปรายชื่อผู้เข้าร่วม ครั้งที่ ' + session;
    $('#dtSub').textContent = s.dateText + (s.title ? ' · ' + s.title : '');
    $('#dtPrintSub').textContent = 'ครั้งที่ ' + session + ' ' + s.dateText + ' เวลา ' + (s.time || '12.00 – 13.00 น.') + (s.title ? ' เรื่อง ' + s.title : '');
    $('#dtSearch').value = ''; $('#dtShowNid').checked = false;
    renderDetail();
    $('#overview').hidden = true; $('#detail').hidden = false; $('#dtTitle').focus && window.scrollTo({ top: 0 });
  }

  function renderDetail() {
    const list = current.attendees;
    const cpd = list.filter(a => a.cpd).length;
    const orgs = new Set(list.map(a => a.org.trim())).size;
    $('#dtStats').innerHTML =
      '<div class="stat"><span>ผู้ลงทะเบียนทั้งหมด</span><b>' + list.length + '</b><em>คน</em></div>' +
      '<div class="stat"><span>ขอรับหน่วยคะแนน</span><b>' + cpd + '</b><em>คน</em></div>' +
      '<div class="stat"><span>ไม่ขอรับหน่วยคะแนน</span><b>' + (list.length - cpd) + '</b><em>คน</em></div>' +
      '<div class="stat"><span>จำนวนหน่วยงาน</span><b>' + orgs + '</b><em>แห่ง</em></div>';
    const q = $('#dtSearch').value.trim().toLowerCase().replace(/-/g, '');
    const show = $('#dtShowNid').checked;
    const rows = list.map((a, i) => Object.assign({ no: i + 1 }, a)).filter(a => !q || (a.name + a.org + a.nid).toLowerCase().replace(/-/g, '').indexOf(q) > -1);
    $('#dtBody').innerHTML = rows.map(a => '<tr><td class="c-no" data-label="ลำดับ">' + a.no + '</td><td data-label="ชื่อ-นามสกุล">' + esc(a.name) + '</td><td data-label="หน่วยงาน">' + esc(a.org) + '</td>' +
      '<td class="c-nid" data-label="เลขประจำตัวประชาชน"><span class="nid-screen">' + esc(show ? fmtNid(a.nid) : maskNid(a.nid)) + '</span><span class="nid-print">' + esc(fmtNid(a.nid)) + '</span></td>' +
      '<td class="c-cpd" data-label="หน่วยคะแนน">' + (a.cpd ? 'ขอรับ' : 'ไม่ขอรับ') + '</td><td class="c-time" data-label="ลงทะเบียนเมื่อ">' + esc(a.time) + '</td>' +
      '<td class="c-cert no-print" data-label="ใบประกาศนียบัตร"><button type="button" class="btn ghost small" data-cert="' + (a.no - 1) + '" aria-label="บันทึกใบประกาศนียบัตรของ ' + esc(a.name) + '">PDF</button>' + (a.sent ? '<br><span class="muted small-t">ส่งอีเมล ' + a.sent + ' ครั้ง</span>' : '') + '</td></tr>').join('');
    $$('#dtBody [data-cert]').forEach(b => b.addEventListener('click', async () => {
      const a = current.attendees[Number(b.dataset.cert)], s = sessions.find(x => x.session === a.session);
      b.disabled = true;
      try { await window.Certificate.download({ id: a.id, name: a.name, session: a.session, dateText: s.dateText, title: s.title }); }
      catch (x) { msg(x.message || 'สร้างไฟล์ไม่สำเร็จ'); } finally { b.disabled = false; }
    }));
    $('#dtEmpty').hidden = rows.length > 0;
  }

  // ---------- รายชื่อผู้จัด (Word) ----------
  async function downloadOrganizers(session, btn) {
    btn.disabled = true;
    busy(true, 'กำลังสร้างไฟล์รายชื่อผู้จัด ครั้งที่ ' + session + '…');
    try {
      const res = await admin('organizerFile', { session });
      if (!res.ok) { msg(res.error); return; }
      const bin = atob(res.data.data), bytes = new Uint8Array(bin.length);
      for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
      const url = URL.createObjectURL(new Blob([bytes], { type: res.data.mimeType || 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
      const a = document.createElement('a'); a.href = url; a.download = res.data.name; document.body.appendChild(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 4000);
      msg('บันทึกไฟล์ ' + res.data.name + ' แล้ว (เปิดใน Word เพื่อสั่งพิมพ์)', true);
    } catch (x) { msg('สร้างไฟล์ไม่สำเร็จ กรุณาลองอีกครั้ง'); }
    finally { busy(false); btn.disabled = false; }
  }

  // ---------- Excel ----------
  function buildWorkbook(list, title) {
    const XLSX = window.XLSX;
    const head = ['ลำดับ', 'ครั้งที่', 'ชื่อ-นามสกุล', 'หน่วยงาน', 'เลขประจำตัวประชาชน', 'ขอรับหน่วยคะแนน', 'ลงทะเบียนเมื่อ', 'เลขที่ลงทะเบียน'];
    const all = [[title], [], head].concat(list.map((a, i) => [i + 1, a.session, a.name, a.org, a.nid, a.cpd ? 'ขอรับ' : 'ไม่ขอรับ', a.time, a.id]));
    const cpdList = list.filter(a => a.cpd);
    const cpd = [['รายชื่อสำหรับนำเข้าหน่วยคะแนนการศึกษาต่อเนื่อง · ' + title], [], ['ลำดับ', 'เลขประจำตัวประชาชน', 'ชื่อ-นามสกุล', 'หน่วยงาน', 'ครั้งที่']]
      .concat(cpdList.map((a, i) => [i + 1, a.nid, a.name, a.org, a.session]));
    const sums = {}; list.forEach(a => { sums[a.session] = sums[a.session] || { n: 0, c: 0 }; sums[a.session].n++; if (a.cpd) sums[a.session].c++; });
    const sum = [['สรุปจำนวนผู้เข้าร่วม · ' + title], [], ['ครั้งที่', 'วันที่จัด', 'ผู้ลงทะเบียน (คน)', 'ขอรับหน่วยคะแนน (คน)', 'ไม่ขอรับ (คน)']]
      .concat(Object.keys(sums).sort((a, b) => a - b).map(k => { const s = sessions.find(x => x.session === Number(k)); return [Number(k), s ? shortDate(s.dateText) : '', sums[k].n, sums[k].c, sums[k].n - sums[k].c]; }));
    const wb = XLSX.utils.book_new();
    [[sum, 'สรุป', [10, 24, 18, 22, 16]], [all, 'รายชื่อทั้งหมด', [7, 8, 30, 36, 20, 16, 18, 16]], [cpd, 'นำเข้าหน่วยคะแนน', [7, 20, 30, 36, 8]]].forEach(([rows, name, widths]) => {
      const ws = XLSX.utils.aoa_to_sheet(rows);
      ws['!cols'] = widths.map(w => ({ wch: w }));
      // เลขประจำตัวประชาชนเป็นข้อความ (ไม่ให้ Excel ตัดเลข 0 หรือแปลงเป็นเลขยกกำลัง)
      const range = XLSX.utils.decode_range(ws['!ref']);
      for (let r = 3; r <= range.e.r; r++) for (let c = 0; c <= range.e.c; c++) {
        const cell = ws[XLSX.utils.encode_cell({ r, c })];
        if (cell && typeof cell.v === 'string' && /^\d{13}$/.test(cell.v)) { cell.t = 's'; cell.z = '@'; }
      }
      XLSX.utils.book_append_sheet(wb, ws, name);
    });
    return wb;
  }

  function saveWorkbook(list, title, file) {
    if (!window.XLSX) { msg('โหลดตัวสร้างไฟล์ Excel ไม่สำเร็จ กรุณารีเฟรชหน้า'); return; }
    window.XLSX.writeFile(buildWorkbook(list, title), file);
  }

  async function downloadSession(session) {
    const list = current && current.session === session ? current.attendees : await fetchAttendees(session);
    if (!list) return;
    const s = sessions.find(x => x.session === session);
    saveWorkbook(list, 'การประชุม Case Study ครั้งที่ ' + session + ' ' + shortDate(s.dateText), 'ผู้เข้าร่วม_CaseStudy_ครั้งที่_' + String(session).padStart(2, '0') + '_' + THAI_MONTHS[s.month - 1] + '_2570.xlsx');
  }

  async function downloadAll() {
    const list = await fetchAttendees('all');
    if (!list) return;
    if (!list.length) { msg('ยังไม่มีผู้ลงทะเบียนเข้าร่วม'); return; }
    list.sort((a, b) => a.session - b.session);
    saveWorkbook(list, 'การประชุม Case Study ประจำเดือน ปี 2570 (รวมทุกครั้ง)', 'ผู้เข้าร่วม_CaseStudy_2570_รวมทุกครั้ง.xlsx');
  }

  // ---------- demo ----------
  function demo(op, d) {
    return new Promise(ok => setTimeout(() => {
      const days = [28, 25, 25, 22, 27, 24, 22, 26, 23, 28, 25, 23];
      if (!window.__s) window.__s = days.map((x, i) => ({ session: i + 1, month: i + 1, dateText: 'วันพฤหัสบดีที่ ' + x + ' ' + THAI_MONTHS[i] + ' 2570', time: '12.00 – 13.00 น.', flag: i === 1, open: i === 1, past: false, count: i === 1 ? 3 : 0, cpd: i === 1 ? 2 : 0, zoom: i === 0 ? { url: 'https://zoom.us/j/9554490026?pwd=VsEPYNQ97bHntBeFYH0DqQjeLvaOz2.1&omn=95397511247', id: '955 449 0026', pass: '1' } : { url: '', id: '', pass: '' }, presenterName: i === 1 ? 'ผู้นำเสนอตัวอย่าง' : '', affiliation: i === 1 ? 'โรงพยาบาลตัวอย่าง' : '', title: i === 1 ? 'ตัวอย่างชื่อเรื่อง' : '' }));
      const att = [{ session: 2, name: 'นางสาวสมใจ ใจดี', org: 'โรงพยาบาลตัวอย่าง', nid: '1101700203450', cpd: true, time: '20/02/2570 10:15', id: 'AT02-A1' },
        { session: 2, name: 'นายใจเย็น เป็นสุข', org: 'สำนักงานสาธารณสุขจังหวัดตัวอย่าง', nid: '-', cpd: false, time: '21/02/2570 09:02', id: 'AT02-A2' },
        { session: 2, name: 'นางมีสุข ยิ้มแย้ม', org: 'โรงพยาบาลตัวอย่าง', nid: '3100600123450', cpd: true, time: '22/02/2570 14:40', id: 'AT02-A3' }];
      if (op === 'overview') ok({ ok: true, data: { sessions: window.__s } });
      else if (op === 'organizerFile') ok({ ok: false, error: 'โหมดตัวอย่าง: สร้างไฟล์ได้เมื่อเชื่อมต่อระบบจริง' });
      else if (op === 'setZoom') ok({ ok: true, data: { session: d.session, zoom: d.zoom } });
      else if (op === 'setOpen') ok({ ok: true, data: { session: d.session, flag: d.open } });
      else if (op === 'attendees') ok({ ok: true, data: { attendees: d.session === 'all' || d.session === 2 ? att : [] } });
    }, 400));
  }

  // ---------- init ----------
  document.addEventListener('DOMContentLoaded', () => {
    $('#demoBanner').hidden = !DEMO;
    $('#loginForm').addEventListener('submit', login);
    $('#logout').addEventListener('click', () => { try { sessionStorage.removeItem('cs2570_admin'); } catch (x) { /* */ } location.reload(); });
    $('#refresh').addEventListener('click', refresh);
    $('#dlAll').addEventListener('click', downloadAll);
    $('#dtBack').addEventListener('click', () => { $('#detail').hidden = true; $('#overview').hidden = false; current = null; });
    $('#dtPrint').addEventListener('click', () => window.print());
    $('#dtExcel').addEventListener('click', () => downloadSession(current.session));
    $('#dtSearch').addEventListener('input', renderDetail);
    $('#dtShowNid').addEventListener('change', renderDetail);
    $('#qrCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#qrUrl').textContent); $('#qrCopy').textContent = 'คัดลอกแล้ว'; setTimeout(() => { $('#qrCopy').textContent = 'คัดลอกลิงก์'; }, 1500); } catch (x) { /* */ } });
    $('#qrOpen').addEventListener('click', () => window.open($('#qrUrl').textContent, '_blank', 'noopener'));
    $('#qrPng').addEventListener('click', qrPng);
    $('#zoomForm').addEventListener('submit', saveZoom);
    $('#zCancel').addEventListener('click', () => $('#zoomDialog').close());
    $('#zUrl').addEventListener('input', updateZoomQr);
    $('#zCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#zUrl').value.trim()); $('#zCopy').textContent = 'คัดลอกแล้ว'; setTimeout(() => { $('#zCopy').textContent = 'คัดลอกลิงก์ Zoom'; }, 1500); } catch (x) { /* */ } });
    $('#zPng').addEventListener('click', () => {
      const cv = $('#zQrBox canvas'); if (!cv) return;
      const s = sessions.find(x => x.session === zSession), id = $('#zId').value.trim(), pw = $('#zPass').value.trim();
      saveQrPng(cv, 'Zoom · Case Study ครั้งที่ ' + zSession + ' · ' + shortDate(s.dateText), (id ? 'Meeting ID ' + id : '') + (pw ? '  Passcode ' + pw : ''), 'QR_Zoom_ครั้งที่_' + String(zSession).padStart(2, '0') + '.png');
    });
    $('#zClose').addEventListener('click', () => $('#zoomDialog').close());
    try { key = sessionStorage.getItem('cs2570_admin') || ''; } catch (x) { /* */ }
    if (key) login(); else $('#key').focus();
  });
})();
