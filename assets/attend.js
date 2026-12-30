(function () {
  'use strict';
  const API_URL = ((window.APP_CONFIG && window.APP_CONFIG.API_URL) || '').trim();
  const DEMO = !API_URL;
  const $ = s => document.querySelector(s);
  const THAI_MONTHS = ['มกราคม', 'กุมภาพันธ์', 'มีนาคม', 'เมษายน', 'พฤษภาคม', 'มิถุนายน', 'กรกฎาคม', 'สิงหาคม', 'กันยายน', 'ตุลาคม', 'พฤศจิกายน', 'ธันวาคม'];
  const session = Number(new URLSearchParams(location.search).get('s'));
  let event = null;

  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  async function getState() {
    if (DEMO) return { schedule: [{ session: session || 2, month: session || 2, dateText: 'วันพฤหัสบดีที่ 25 กุมภาพันธ์ 2570', time: '12.00 – 13.00 น.', status: 'จองแล้ว', presenterName: 'ผู้นำเสนอตัวอย่าง', affiliation: 'โรงพยาบาลตัวอย่าง', title: 'ตัวอย่างชื่อเรื่อง Case Study', region: 5, attendOpen: true }] };
    const r = await fetch(API_URL + '?action=state'); const j = await r.json();
    if (!j.ok) throw new Error(j.error); return j.data;
  }
  async function post(data) {
    if (DEMO) return new Promise(ok => setTimeout(() => ok({ ok: true, data: { id: 'AT02-DEMO', session: data.session, dateText: event.dateText, time: event.time, cpd: data.nid !== '-', zoom: { url: 'https://zoom.us/j/9554490026?pwd=VsEPYNQ97bHntBeFYH0DqQjeLvaOz2.1&omn=95397511247', id: '955 449 0026', pass: '1' } } }), 600));
    const r = await fetch(API_URL, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify({ action: 'attend', data }) });
    return r.json();
  }

  function showMsg(html, kind) { const m = $('#msg'); m.className = 'notice ' + (kind || 'error'); m.innerHTML = html; m.hidden = false; }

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
  };
  function setErr(k, msg) {
    $('#' + k + '-err').textContent = msg || '';
    const el = $('#' + k);
    if (msg) el.setAttribute('aria-invalid', 'true'); else el.removeAttribute('aria-invalid');
  }

  function formatNid(v) {
    if (v.trim() === '-') return '-';
    const d = v.replace(/\D/g, '').slice(0, 13);
    const parts = [d.slice(0, 1), d.slice(1, 5), d.slice(5, 10), d.slice(10, 12), d.slice(12, 13)].filter(Boolean);
    return parts.join('-');
  }

  async function onSubmit(e) {
    e.preventDefault();
    const errors = [];
    let first = null;
    Object.keys(rules).forEach(k => { const m = rules[k]($('#' + k).value); setErr(k, m); if (m) { errors.push(m); first = first || $('#' + k); } });
    if (!$('#consent').checked) { $('#consent-err').textContent = 'กรุณาให้ความยินยอมก่อนลงทะเบียน'; errors.push('กรุณาให้ความยินยอม PDPA'); first = first || $('#consent'); }
    else $('#consent-err').textContent = '';
    const box = $('#formErrors');
    if (errors.length) { box.innerHTML = '<strong>กรุณาตรวจสอบข้อมูล</strong><ul>' + errors.map(x => '<li>' + esc(x) + '</li>').join('') + '</ul>'; box.hidden = false; first.focus(); return; }
    box.hidden = true;
    const nidRaw = $('#nid').value.trim();
    const payload = { session: event.session, name: $('#name').value.trim(), org: $('#org').value.trim(), nid: nidRaw === '-' ? '-' : nidRaw.replace(/\D/g, ''), consent: true };
    $('#overlay').hidden = false; $('#submitBtn').disabled = true;
    try {
      const res = await post(payload);
      if (!res.ok && res.code === 'DUP' && res.data) {
        $('#attendForm').hidden = true;
        $('#successHead').textContent = 'ท่านลงทะเบียนครั้งนี้ไว้แล้ว';
        $('#successText').textContent = 'ครั้งที่ ' + res.data.session + ' ' + res.data.dateText + ' เวลา ' + (res.data.time || '12.00 – 13.00 น.');
        $('#successCpd').textContent = ''; $('#refBox').hidden = true;
        showZoom(res.data.zoom);
        $('#success').hidden = false; $('#success').focus();
        return;
      }
      if (!res.ok) { box.innerHTML = '<strong>ลงทะเบียนไม่สำเร็จ</strong><p style="margin:4px 0 0">' + esc(res.error) + '</p>'; box.hidden = false; box.focus(); return; }
      try { localStorage.setItem('cs2570_attendee', JSON.stringify({ name: payload.name, org: payload.org })); } catch (x) { /* ignore */ }
      $('#attendForm').hidden = true;
      $('#successText').textContent = payload.name + ' ลงทะเบียนเข้าร่วมครั้งที่ ' + res.data.session + ' ' + res.data.dateText + ' เวลา ' + (res.data.time || '12.00 – 13.00 น.');
      $('#successCpd').textContent = res.data.cpd ? 'ระบบบันทึกเลขประจำตัวประชาชนเพื่อนำเข้าหน่วยคะแนนการศึกษาต่อเนื่องแล้ว กรุณาตรวจสอบว่าท่านเข้าใช้งาน One Platform และเว็บไซต์การศึกษาต่อเนื่องเรียบร้อยแล้ว' : 'ท่านเลือกไม่ขอรับหน่วยคะแนนการศึกษาต่อเนื่อง';
      $('#refCode').textContent = res.data.id; $('#refBox').hidden = false; $('#successHead').textContent = 'ลงทะเบียนเรียบร้อย';
      showZoom(res.data.zoom);
      $('#success').hidden = false; $('#success').focus();
    } catch (x) {
      box.innerHTML = '<strong>เชื่อมต่อระบบไม่สำเร็จ</strong><p style="margin:4px 0 0">กรุณาตรวจสอบอินเทอร์เน็ตแล้วลองอีกครั้ง</p>'; box.hidden = false; box.focus();
    } finally { $('#overlay').hidden = true; $('#submitBtn').disabled = false; }
  }

  function showZoom(z) {
    const has = z && (z.url || z.id);
    $('#zoomBox').hidden = !has; $('#zoomPending').hidden = !!has;
    if (!has) return;
    const join = $('#zoomJoin');
    if (z.url && /^https:\/\//.test(z.url)) { join.href = z.url; join.hidden = false; } else join.hidden = true;
    $('#zoomId').textContent = z.id || '-';
    $('#zoomPass').textContent = z.pass || '-';
    $('#zoomUrl').textContent = z.url || '-';
    $('#zoomCopy').hidden = !z.url;
  }

  async function init() {
    $('#demoBanner').hidden = !DEMO;
    if (!(session >= 1 && session <= 12)) { showMsg('ลิงก์ไม่ถูกต้อง กรุณาใช้ลิงก์ลงทะเบียนที่ได้รับจากผู้จัด'); return; }
    let st;
    try { st = await getState(); } catch (e) { showMsg('โหลดข้อมูลไม่สำเร็จ กรุณารีเฟรชหน้าอีกครั้ง'); return; }
    event = st.schedule.find(s => s.session === session);
    if (!event) { showMsg('ไม่พบกิจกรรมครั้งที่ ' + session); return; }
    $('#evNo').textContent = 'ครั้งที่ ' + event.session + ' · ' + THAI_MONTHS[event.month - 1] + ' 2570';
    $('#evTitle').textContent = event.title || 'การประชุม Case Study ประจำเดือน';
    $('#evDate').textContent = event.dateText;
    $('#evTime').textContent = (event.time || '12.00 – 13.00 น.') + ' · Zoom Meeting';
    if (event.presenterName || event.affiliation) {
      $('#evPresenter').textContent = [event.presenterName, event.affiliation].filter(Boolean).join(' · ') + (event.region ? ' (เขตสุขภาพที่ ' + event.region + ')' : '');
    } else $('#evPresenterRow').hidden = true;
    $('#eventCard').hidden = false;
    document.title = 'ลงทะเบียนเข้าร่วม ครั้งที่ ' + event.session + ' · Case Study 2570';
    if (!event.attendOpen) { showMsg('<strong>ขณะนี้ปิดรับลงทะเบียนเข้าร่วมครั้งที่ ' + event.session + '</strong><br>หากมีข้อสงสัยกรุณาติดต่อผู้จัด', 'warn'); return; }
    $('#attendForm').hidden = false;
    try { const last = JSON.parse(localStorage.getItem('cs2570_attendee') || 'null'); if (last) { $('#name').value = last.name || ''; $('#org').value = last.org || ''; } } catch (e) { /* ignore */ }
  }

  document.addEventListener('DOMContentLoaded', () => {
    Object.keys(rules).forEach(k => {
      $('#' + k).addEventListener('blur', () => setErr(k, rules[k]($('#' + k).value)));
      $('#' + k).addEventListener('input', () => { if ($('#' + k).getAttribute('aria-invalid')) setErr(k, rules[k]($('#' + k).value)); });
    });
    $('#nid').addEventListener('input', e => { const pos = e.target.value; e.target.value = formatNid(pos); });
    $('#consent').addEventListener('change', () => { $('#consent-err').textContent = ''; });
    $('#attendForm').addEventListener('submit', onSubmit);
    $('#zoomCopy').addEventListener('click', async () => { try { await navigator.clipboard.writeText($('#zoomUrl').textContent); $('#zoomCopy').textContent = 'คัดลอกแล้ว'; } catch (x) { /* ignore */ } });
    $('#again').addEventListener('click', () => { $('#attendForm').reset(); $('#success').hidden = true; $('#attendForm').hidden = false; $('#name').focus(); });
    init();
  });
})();
