/* สร้างใบประกาศ (เกียรติบัตร) เป็นภาพบน canvas แล้วแปลงเป็น PDF A4 แนวนอน
   ใช้ร่วมกันใน attend.html และ admin.html · ต้องโหลด jsPDF ก่อน */
(function () {
  'use strict';
  const W = 2000, H = 1414;
  const FONT = '"Sarabun", "Noto Sans Thai", "Leelawadee UI", "Tahoma", sans-serif';
  const C = { teal: '#0F766E', tealDark: '#115E59', navy: '#0F2942', gold: '#B8860B', text: '#1F2937', muted: '#5B6B7A' };
  const CFG = Object.assign({
    heading: 'ใบประกาศนียบัตร',
    org1: 'คณะกรรมการพัฒนาระบบบริการสังคมสงเคราะห์และสวัสดิการสังคม',
    org2: 'สำนักงานปลัดกระทรวงสาธารณสุข',
    signerName: 'สค.ร. ศราวุธ หรีกประโคน',
    signerPos1: 'นักสังคมสงเคราะห์ชำนาญการ',
    signerPos2: 'รองประธานคณะกรรมการพัฒนาระบบบริการสังคมสงเคราะห์และสวัสดิการสังคม',
    signerPos3: 'สำนักงานปลัดกระทรวงสาธารณสุข',
    logo: 'assets/logo-cert.png',
    signature: 'assets/signature.png',
  }, window.CERT_CONFIG || {});

  const imgCache = {};
  function loadImg(src) {
    if (!imgCache[src]) imgCache[src] = new Promise((ok, fail) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => fail(new Error('โหลดภาพไม่ได้: ' + src)); i.src = src; });
    return imgCache[src];
  }

  function wrap(ctx, text, maxW) {
    // ตัดบรรทัดภาษาไทยด้วย Intl.Segmenter (ตัดตามคำ) ถ้าไม่มีจะตัดตามช่องว่าง/ตัวอักษร
    const segs = (typeof Intl !== 'undefined' && Intl.Segmenter)
      ? Array.from(new Intl.Segmenter('th', { granularity: 'word' }).segment(text), s => s.segment)
      : text.split(/(\s+)/);
    const lines = []; let line = '';
    segs.forEach(seg => {
      const t = line + seg;
      if (ctx.measureText(t).width > maxW && line) { lines.push(line.trim()); line = seg.trimStart(); }
      else line = t;
    });
    if (line.trim()) lines.push(line.trim());
    if (lines.length === 2) {
      // จัด 2 บรรทัดให้ยาวใกล้เคียงกัน (ไม่ให้เหลือคำเดียวในบรรทัดล่าง)
      let best = null;
      for (let i = 1; i < segs.length; i++) {
        const a = segs.slice(0, i).join('').trim(), b = segs.slice(i).join('').trim();
        const wa = ctx.measureText(a).width, wb = ctx.measureText(b).width;
        if (wa > maxW || wb > maxW) continue;
        const m = Math.max(wa, wb);
        if (!best || m < best.m) best = { m, a, b };
      }
      if (best) return [best.a, best.b];
    }
    return lines;
  }

  function fitFont(ctx, text, weight, size, maxW, min) {
    let s = size;
    do { ctx.font = weight + ' ' + s + 'px ' + FONT; if (ctx.measureText(text).width <= maxW) break; s -= 2; } while (s > min);
    return s;
  }

  function centerText(ctx, text, y, size, weight, color) {
    ctx.font = (weight || 'normal') + ' ' + size + 'px ' + FONT;
    ctx.fillStyle = color || C.text; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
    ctx.fillText(text, W / 2, y);
  }

  function frame(ctx) {
    ctx.fillStyle = '#FFFFFF'; ctx.fillRect(0, 0, W, H);
    // พื้นไล่สีอ่อนที่มุม
    const g1 = ctx.createRadialGradient(0, 0, 0, 0, 0, 900); g1.addColorStop(0, 'rgba(15,118,110,.10)'); g1.addColorStop(1, 'rgba(15,118,110,0)');
    ctx.fillStyle = g1; ctx.fillRect(0, 0, W, H);
    const g2 = ctx.createRadialGradient(W, H, 0, W, H, 900); g2.addColorStop(0, 'rgba(15,41,66,.10)'); g2.addColorStop(1, 'rgba(15,41,66,0)');
    ctx.fillStyle = g2; ctx.fillRect(0, 0, W, H);
    // กรอบคู่
    ctx.strokeStyle = C.teal; ctx.lineWidth = 16; ctx.strokeRect(40, 40, W - 80, H - 80);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 3; ctx.strokeRect(70, 70, W - 140, H - 140);
    // ลวดลายมุม
    ctx.strokeStyle = C.gold; ctx.lineWidth = 3;
    [[70, 70, 1, 1], [W - 70, 70, -1, 1], [70, H - 70, 1, -1], [W - 70, H - 70, -1, -1]].forEach(([x, y, dx, dy]) => {
      ctx.beginPath(); ctx.moveTo(x + dx * 110, y + dy * 22); ctx.lineTo(x + dx * 22, y + dy * 22); ctx.lineTo(x + dx * 22, y + dy * 110); ctx.stroke();
      ctx.beginPath(); ctx.arc(x + dx * 22, y + dy * 22, 7, 0, Math.PI * 2); ctx.fillStyle = C.gold; ctx.fill();
    });
  }

  async function render(d) {
    if (document.fonts && document.fonts.load) {
      try { await Promise.all(['bold 60px Sarabun', '40px Sarabun', 'bold 40px "Noto Sans Thai"'].map(f => document.fonts.load(f, 'ทดสอบ'))); } catch (e) { /* ใช้ฟอนต์สำรอง */ }
    }
    const [logo, sig] = await Promise.all([loadImg(CFG.logo).catch(() => null), loadImg(CFG.signature).catch(() => null)]);
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d');
    frame(ctx);

    if (logo) ctx.drawImage(logo, W / 2 - 120, 115, 240, 240);
    centerText(ctx, CFG.org1, 420, 42, 'bold', C.navy);
    centerText(ctx, CFG.org2, 472, 38, '600', C.navy);
    centerText(ctx, 'ขอมอบใบประกาศนียบัตรฉบับนี้เพื่อแสดงว่า', 575, 38, 'normal', C.text);

    const ns = fitFont(ctx, d.name, 'bold', 84, 1600, 44);
    centerText(ctx, d.name, 695, ns, 'bold', C.teal);
    ctx.strokeStyle = C.gold; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(W / 2 - 540, 728); ctx.lineTo(W / 2 + 540, 728); ctx.stroke();

    let y = 810;
    centerText(ctx, 'ได้เข้าร่วมกิจกรรม การประชุม Case Study ประจำเดือน ปี 2570 ครั้งที่ ' + d.session, y, 38, '600', C.text);
    if (d.title) {
      ctx.font = 'normal 36px ' + FONT;
      wrap(ctx, 'เรื่อง “' + d.title + '”', 1560).slice(0, 2).forEach(line => { y += 54; centerText(ctx, line, y, 36, 'normal', C.text); });
    }
    y += 54;
    centerText(ctx, 'ผ่านระบบออนไลน์ Zoom Meeting เมื่อ' + d.dateText, y, 36, 'normal', C.text);

    // ลายเซ็น
    const sigTop = Math.max(y + 30, 990);
    if (sig) { const h = 140, w = sig.width * h / sig.height; ctx.drawImage(sig, W / 2 - w / 2, sigTop, w, h); }
    const by = sigTop + 175;
    centerText(ctx, '(' + CFG.signerName + ')', by, 34, '600', C.navy);
    centerText(ctx, CFG.signerPos1, by + 44, 30, 'normal', C.text);
    centerText(ctx, CFG.signerPos2, by + 86, 28, 'normal', C.text);
    centerText(ctx, CFG.signerPos3, by + 124, 28, 'normal', C.text);

    if (d.id) {
      ctx.font = 'normal 22px ' + FONT; ctx.fillStyle = C.muted; ctx.textAlign = 'left';
      ctx.fillText('เลขที่ ' + d.id, 130, H - 118);
    }
    return cv;
  }

  async function toPdf(d) {
    const cv = await render(d);
    const JsPDF = window.jspdf && window.jspdf.jsPDF;
    if (!JsPDF) throw new Error('โหลดตัวสร้าง PDF ไม่สำเร็จ กรุณารีเฟรชหน้า');
    const pdf = new JsPDF({ orientation: 'landscape', unit: 'mm', format: 'a4', compress: true });
    pdf.setProperties({ title: CFG.heading + ' ' + d.name, author: CFG.org1, subject: 'การประชุม Case Study ครั้งที่ ' + d.session });
    pdf.addImage(cv.toDataURL('image/jpeg', 0.9), 'JPEG', 0, 0, 297, 210);
    return pdf;
  }

  function fileName(d) {
    return 'ใบประกาศนียบัตร_CaseStudy_ครั้งที่_' + String(d.session).padStart(2, '0') + '_' + String(d.name).replace(/[\\/:*?"<>|]+/g, '').replace(/\s+/g, '_') + '.pdf';
  }

  window.Certificate = {
    render,
    async download(d) { const pdf = await toPdf(d); pdf.save(fileName(d)); },
    async base64(d) { const pdf = await toPdf(d); return { name: fileName(d), data: pdf.output('datauristring').split(',')[1] }; },
    async previewUrl(d) { const cv = await render(d); return cv.toDataURL('image/jpeg', 0.8); },
  };
})();
