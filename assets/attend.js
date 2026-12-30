(function () {
  'use strict';
  const API_URL = ((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL;
  const $ = (s, el) => (el || document).querySelector(s);
  const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const params = new URLSearchParams(location.search);
  const session = Number(params.get('s'));
  let ev = null, timer = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const hhmm = ms => { const d = new Date(ms); return String(d.getHours()).padStart(2, '0') + '.' + String(d.getMinutes()).padStart(2, '0'); };

  // ---------- API ----------
  async function getEvent() {
    if (DEMO) return demoEvent();
    const r = await fetch(API_URL + '?action=event&s=' + session); const j = await r.json();
    if (!j.ok) throw new Error(j.error); return j.data;
  }
  async function post(action, data) {
    if (DEMO) return demoPost(action, data);
    const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action, data }) });
    return r.json();
  }

  function showMsg(html, kind) { const m = $('#msg'); m.className = 'notice ' + (kind || 'error'); m.innerHTML = html; m.hidden = false; }

  // ---------- validation ----------
  function validNid(v) {
    v = v.replace(/[\s-]/g, '');
    if (!/^\d{13}$/.test(v)) return false;
    let sum = 0; for (let i = 0; i < 12; i++) sum += Number(v[i]) * (13 - i);
    return (11 - (sum % 11)) % 10 === Number(v[12]);
  }
  const rules = {
    name: v => v.trim() ? '' : 'กรุณากรอกชื่อ-นามสกุล',
    org: v => v.trim() ? '' : 'กรุณากรอกหน่วยงาน',
    nid: v => { v = v.trim(); if (v === '-') return ''; if (!v) return 'กรุณากรอกเลขประจำตัวประชาชน หรือใส่ - หากไม่ประสงค์รับหน่วยคะแนน'; return validNid(v) ? '' : 'เลขประจำตัวประชาชนไม่ถูกต้อง กรุณาตรวจสอบ 13 หลัก'; },
    email: v => !v.trim() || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v.trim()) ? '' : 'รูปแบบอีเมลไม่ถูกต้อง',
  };
  function setErr(k, msg) {
    $('#' + k + '-err').textContent = msg || '';
    const el = $('#' + k);
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }
  function formatNid(v) {
    if (v.trim() === '-') return '-';
    const d = v.replace(/\D/g, '').slice(0, 13);
    return [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12, 13)].filter(Boolean).join('-');
  }

  // ---------- ใบประกาศนียบัตร ----------
  function mountCert(panel, cert, email) {
    panel.innerHTML = '';
    panel.appendChild($('#certTpl').content.cloneNode(true));
    const img = $('.cert-preview img', panel), status = $('.c-status', panel), mail = $('.c-email', panel);
    if (email) mail.value = email;
    window.Certificate.previewUrl(cert).then(u => { img.src = u; }).catch(() => { $('.cert-preview', panel).hidden = true; });
    $('.c-dl', panel).addEventListener('click', async e => {
      const b = e.currentTarget; b.disabled = true; status.textContent = 'กำลังสร้างไฟล์ PDF…';
      try { await window.Certificate.download(cert); status.textContent = 'บันทึกใบประกาศนียบัตรแล้ว'; }
      catch (x) { status.textContent = x.message || 'สร้างไฟล์ไม่สำเร็จ'; } finally { b.disabled = false; }
    });
    const send = async () => {
      const to = mail.value.trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(to)) { status.textContent = 'กรุณากรอกอีเมลให้ถูกต้อง'; mail.focus(); return; }
      const b = $('.c-send', panel); b.disabled = true; status.textContent = 'กำลังส่งใบประกาศนียบัตรไปที่ ' + to + '…';
      try {
        const f = await window.Certificate.base64(cert);
        const res = await post('sendCertificate', { id: cert.id, name: cert.name, email: to, pdf: f.data, fileName: f.name });
        status.textContent = res.ok ? 'ส่งใบประกาศนียบัตรไปที่ ' + res.data.email + ' แล้ว (หากไม่พบ กรุณาตรวจสอบในโฟลเดอร์ Spam/Junk)' : res.error;
      } catch (x) { status.textContent = 'ส่งอีเมลไม่สำเร็จ กรุณากดบันทึกไฟล์แทน'; }
      finally { b.disabled = false; }
    };
    $('.c-send', panel).addEventListener('click', send);
    return { send };
  }

  // ---------- ลงทะเบียน ----------
  async function onSubmit(e) {
    e.preventDefault();
    const errors = []; let first = null;
    Object.keys(rules).forEach(k => { const m = rules[k]($('#' + k).value); setErr(k, m); if (m) { errors.push(m); first = first || $('#' + k); } });
    if (!$('#consent').checked) { $('#consent-err').textContent = 'กรุณาให้ความยินยอมก่อนลงทะเบียน'; errors.push('กรุณาให้ความยินยอม PDPA'); first = first || $('#consent'); }
    else $('#consent-err').textContent = '';
    const box = $('#formErrors');
    if (errors.length) { box.innerHTML = '<strong>กรุณาตรวจสอบข้อมูล</strong><ul>' + errors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; box.hidden = false; first.focus(); return; }
    box.hidden = true;
    const nidRaw = $('#nid').value.trim();
    const payload = { session: ev.session, name: $('#name').value.trim(), org: $('#org').value.trim(), nid: nidRaw === '-' ? '-' : nidRaw.replace(/\D/g, ''), email: $('#email').value.trim(), consent: true };
    $('#overlay').hidden = false; $('#submitBtn').disabled = true;
    try {
      const res = await post('attend', payload);
      if (!res.ok && res.code === 'DUP' && res.data) {
        showSuccess('ท่านลงทะเบียนครั้งนี้ไว้แล้ว', res.data, false, payload.email);
        return;
      }
      if (!res.ok) { box.innerHTML = '<strong>ลงทะเบียนไม่สำเร็จ</strong><p style="margin:4px 0 0">' + esc(res.error) + '</p>'; box.hidden = false; box.focus(); if (res.code === 'CLOSED') load(); return; }
      try { localStorage.setItem('cs2570_attendee', JSON.stringify({ name: payload.name, org: payload.org, email: payload.email })); } catch (x) { /* ignore */ }
      const c = showSuccess('ลงทะเบียนเรียบร้อย', res.data, true, payload.email);
      if (payload.email && c) c.send();
    } catch (x) {
      box.innerHTML = '<strong>เชื่อมต่อระบบไม่สำเร็จ</strong><p style="margin:4px 0 0">กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>'; box.hidden = false; box.focus();
    } finally { $('#overlay').hidden = true; $('#submitBtn').disabled = false; }
  }

  function showSuccess(head, d, isNew, email) {
    $('#attendForm').hidden = true; $('#phaseBox').hidden = true; $('#certLookup').hidden = true;
    $('#successHead').textContent = head;
    $('#successText').textContent = (d.cert ? d.cert.name + ' · ' : '') + 'ครั้งที่ ' + d.session + ' ' + d.dateText;
    $('#successCpd').textContent = isNew ? (d.cpd ? 'บันทึกเลขประจำตัวประชาชนเพื่อนำเข้าหน่วยคะแนนการศึกษาต่อเนื่องแล้ว กรุณาตรวจสอบว่าท่านเข้าใช้งาน One Platform และเว็บไซต์การศึกษาต่อเนื่องเรียบร้อยแล้ว' : 'ท่านเลือกไม่ขอรับหน่วยคะแนนการศึกษาต่อเนื่อง') : '';
    $('#refBox').hidden = !(d.cert && d.cert.id); $('#refCode').textContent = d.cert ? d.cert.id : '';
    $('#success').hidden = false; $('#success').focus();
    window.scrollTo({ top: $('#success').offsetTop - 16, behavior: 'smooth' });
    return d.cert ? mountCert($('#certPanel'), d.cert, email) : null;
  }

  async function onLookup(e) {
    e.preventDefault();
    const name = $('#clName').value.trim(), nidRaw = $('#clNid').value.trim();
    $('#cl-err').textContent = '';
    if (!name || !nidRaw) { $('#cl-err').textContent = 'กรุณากรอกชื่อ-นามสกุล และเลขประจำตัวประชาชน (หรือ -)'; return; }
    $('#clBtn').disabled = true;
    try {
      const res = await post('certLookup', { session: ev.session, name, nid: nidRaw === '-' ? '-' : nidRaw.replace(/\D/g, '') });
      if (!res.ok) { $('#cl-err').textContent = res.error; $('#clPanel').innerHTML = ''; return; }
      mountCert($('#clPanel'), res.data.cert, res.data.email);
    } catch (x) { $('#cl-err').textContent = 'เชื่อมต่อระบบไม่สำเร็จ'; }
    finally { $('#clBtn').disabled = false; }
  }

  // ---------- แสดงสถานะตามเวลา ----------
  function renderPhase() {
    clearTimeout(timer);
    const box = $('#phaseBox'); box.hidden = false;
    $('#attendForm').hidden = true; $('#certLookup').hidden = true;
    const now = Date.now();
    let phase = ev.phase;
    // ปรับสถานะตามนาฬิกาเครื่อง (เซิร์ฟเวอร์ตรวจซ้ำตอนส่ง)
    if (phase !== 'off' && ev.windowStart) phase = now < ev.windowStart ? 'before' : (now > ev.windowEnd ? 'after' : 'open');
    if (phase === 'off') {
      box.className = 'notice warn phase'; box.innerHTML = '<strong>ยังไม่เปิดลิงก์ลงทะเบียนครั้งที่ ' + ev.session + '</strong><br>กรุณาติดตามประกาศจากผู้จัด';
    } else if (phase === 'before') {
      box.className = 'notice deadline phase';
      box.innerHTML = '<strong>ลงทะเบียนได้ระหว่างเข้าร่วมกิจกรรม</strong><br>เปิดรับ ' + esc(ev.windowText) + ' · ฟอร์มจะเปิดให้ลงทะเบียนระหว่างกิจกรรม และปิดเมื่อจบกิจกรรม';
      timer = setTimeout(load, Math.min(ev.windowStart - now + 1500, 2147483000));
    } else if (phase === 'open') {
      box.className = 'notice deadline phase';
      box.innerHTML = '<strong>เปิดรับลงทะเบียนอยู่</strong> · กรุณาลงทะเบียนก่อนเวลา <strong>' + hhmm(ev.windowEnd) + ' น.</strong> เพื่อรับใบประกาศนียบัตร';
      $('#closeAt').textContent = ev.windowEnd ? '(ปิด ' + hhmm(ev.windowEnd) + ' น.)' : '';
      $('#attendForm').hidden = false; $('#certLookup').hidden = false;
      if (ev.windowEnd) timer = setTimeout(renderPhaseClosed, Math.min(ev.windowEnd - now + 1000, 2147483000));
    } else {
      renderPhaseClosed();
    }
  }
  function renderPhaseClosed() {
    if (!$('#success').hidden) return;
    const box = $('#phaseBox');
    box.className = 'notice warn phase'; box.hidden = false;
    box.innerHTML = '<strong>ปิดรับลงทะเบียนเข้าร่วมครั้งที่ ' + ev.session + ' แล้ว</strong><br>ผู้ที่ลงทะเบียนแล้วขอรับใบประกาศนียบัตรอีกครั้งได้ด้านล่าง';
    $('#attendForm').hidden = true; $('#certLookup').hidden = false;
  }

  async function load() {
    try { ev = await getEvent(); } catch (e) { showMsg('โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง'); return; }
    $('#evNo').textContent = 'ครั้งที่ ' + ev.session + ' · ' + THAI_MONTHS[ev.month - 1] + ' 2570';
    $('#evTitle').textContent = ev.title || 'การประชุม Case Study ประจำเดือน';
    $('#evDate').textContent = ev.dateText;
    $('#evTime').textContent = (ev.time || '12.00 – 13.00 น.') + ' · Zoom Meeting';
    if (ev.presenterName || ev.affiliation) $('#evPresenter').textContent = [ev.presenterName, ev.affiliation].filter(Boolean).join(' · ') + (ev.region ? ' (เขตสุขภาพที่ ' + ev.region + ')' : '');
    else $('#evPresenterRow').hidden = true;
    $('#eventCard').hidden = false;
    document.title = 'ลงทะเบียนเข้าร่วม ครั้งที่ ' + ev.session + ' · Case Study 2570';
    if ($('#success').hidden) renderPhase();
  }

  function init() {
    $('#demoBanner').hidden = !DEMO;
    if (!(session >= 1 && session <= 12)) { showMsg('ลิงก์ไม่ถูกต้อง กรุณาใช้ลิงก์ลงทะเบียนที่ได้รับจากผู้จัด'); return; }
    Object.keys(rules).forEach(k => {
      $('#' + k).addEventListener('blur', () => setErr(k, rules[k]($('#' + k).value)));
      $('#' + k).addEventListener('input', () => { if ($('#' + k).getAttribute('aria-invalid')) setErr(k, rules[k]($('#' + k).value)); });
    });
    $('#nid').addEventListener('input', e => { e.target.value = formatNid(e.target.value); });
    $('#clNid').addEventListener('input', e => { e.target.value = formatNid(e.target.value); });
    $('#consent').addEventListener('change', () => { $('#consent-err').textContent = ''; });
    $('#attendForm').addEventListener('submit', onSubmit);
    $('#clForm').addEventListener('submit', onLookup);
    $('#again').addEventListener('click', () => { $('#attendForm').reset(); $('#success').hidden = true; $('#certPanel').innerHTML = ''; renderPhase(); $('#name').focus(); });
    try { const last = JSON.parse(localStorage.getItem('cs2570_attendee') || 'null'); if (last) { $('#name').value = last.name || ''; $('#org').value = last.org || ''; $('#email').value = last.email || ''; } } catch (e) { /* ignore */ }
    load();
  }

  // ---------- โหมดตัวอย่าง (?demo=before|open|after|off) ----------
  function demoEvent() {
    const mode = params.get('demo') || 'open', now = Date.now();
    const win = { before: [now + 3600e3, now + 7200e3], open: [now - 600e3, now + 1800e3], after: [now - 7200e3, now - 3600e3], off: [now - 600e3, now + 1800e3] }[mode];
    return Promise.resolve({ session: session, month: session, dateText: 'วันพฤหัสบดีที่ 28 มกราคม 2570', time: '12.00 – 13.00 น.', title: 'การจัดการรายกรณีผู้สูงอายุที่ถูกทอดทิ้ง (ตัวอย่าง)', presenterName: 'ผู้นำเสนอตัวอย่าง', affiliation: 'โรงพยาบาลเสนา', region: 4,
      phase: mode, windowText: 'วันพฤหัสบดีที่ 28 มกราคม 2570 เวลา 12.00 – 13.00 น.', windowStart: win[0], windowEnd: win[1] });
  }
  function demoPost(action, d) {
    return new Promise(ok => setTimeout(() => {
      const cert = { id: 'AT01-DEMO01', name: d.name, session: session, dateText: 'วันพฤหัสบดีที่ 28 มกราคม 2570', title: 'การจัดการรายกรณีผู้สูงอายุที่ถูกทอดทิ้ง (ตัวอย่าง)' };
      if (action === 'attend') ok({ ok: true, data: { id: cert.id, session, dateText: cert.dateText, cpd: d.nid !== '-', cert } });
      else if (action === 'certLookup') ok({ ok: true, data: { cert, email: '' } });
      else ok({ ok: false, error: 'โหมดตัวอย่าง: ส่งอีเมลได้เมื่อเชื่อมต่อระบบจริง' });
    }, 500));
  }

  document.addEventListener('DOMContentLoaded', init);
})();
