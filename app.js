/**
 * ============================================================================
 * ระบบเวียนเอกสารอิเล็กทรอนิกส์ HQD (Frontend Application v4.0)
 * Vanilla JavaScript • Native <dialog> • 100% Google Sheets & Google Drive
 * ----------------------------------------------------------------------------
 * ไฮไลต์การออกแบบ v4.0:
 *  - ฐานข้อมูลเดียว (Single Source of Truth): Google Sheets + Drive ผ่าน Apps Script
 *  - เข้าสู่ระบบด้วยรหัสพนักงานอย่างเดียว (ไม่ต้องจำรหัสผ่าน/PIN)
 *  - แยกโหมดการทำงานชัดเจน:
 *      1) เอกสารของฉัน (มุมมองผู้รับหนังสือส่วนตัว)
 *      2) จัดการหนังสือเวียน (สำหรับ Admin & Super Admin — อัปโหลด/แก้ไข/แทร็กรายเรื่อง & รายคน)
 *      3) ตั้งค่าผู้ใช้งานและสิทธิ์ (เฉพาะ Super Admin เท่านั้น)
 *  - รองรับแนบหลายไฟล์ + ลิงก์ภายนอก + สรุปหมายเหตุ + แก้ไขเอกสารเดิมโดยประวัติคนอ่านไม่หาย
 *  - ป้องกันปัญหา "อัปโหลดสำเร็จแต่ขึ้นว่าไม่สำเร็จ" ด้วยการแยก uploadFile + ตรวจสอบซ้ำอัตโนมัติ
 * ============================================================================
 */

(() => {
  'use strict';

  /* ==========================================================================
     1. CONFIGURATION & CONSTANTS
     ========================================================================== */
  const CONFIG = {
    GAS_API_URL: 'https://script.google.com/macros/s/AKfycbwh-PvW0UNXCz99CbzZJx9QJxhwL-M13P0fDn_55NTT_r942YryR6OuGhdmZiKlcVW_/exec',
    SHEET_MASTER_ID: '167gvGXW7EeK4fdKJED1TKhqRiMJmFkte5-sH3Ybigk8',
    BOOTSTRAP_SUPERADMIN_ID: '020482', // นาย ธนพล จันทรพร

    STORAGE_SESSION: 'HQD_V4_SESSION',
    STORAGE_CACHE: 'HQD_V4_DATA_CACHE',
    STORAGE_FONT: 'HQD_V4_FONT_SCALE',
    STORAGE_OPENED: 'HQD_V4_OPENED_DOCS',
    STORAGE_PENDING_ACKS: 'HQD_V4_PENDING_ACKS',
    STORAGE_MODE: 'HQD_V4_ACTIVE_MODE',
    STORAGE_GAS_URL: 'HQD_V4_GAS_URL_OVERRIDE',

    SYNC_INTERVAL_MS: 45000,
    MIN_SYNC_GAP_MS: 6000,
    REQUEST_TIMEOUT_MS: 30000,
    UPLOAD_TIMEOUT_MS: 240000,
    MAX_FILE_MB: 20,
    NEAR_DEADLINE_DAYS: 3,
    PENDING_ACK_TTL_MS: 14 * 24 * 60 * 60 * 1000,
  };

  const APP_TITLE = 'ระบบเวียนเอกสาร HQD';
  const THAI_MONTHS = ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'];
  const PRIORITY_RANK = { 'ด่วนที่สุด': 3, 'ด่วน': 2, 'ปกติ': 1 };
  const ROLE_LABELS = {
    superadmin: 'Super Admin',
    admin: 'Admin (ผู้ส่งหนังสือ)',
    user: 'User (ผู้รับหนังสือ)'
  };

  const DEFAULT_USERS_SEED = [
    { id: '000826', name: 'นาง วันทนา วีระถาวร', department: 'พยาบาล', role: 'user', email: '' },
    { id: '001668', name: 'น.ส. ณัฏฐ์พิชญา ศรีตพงษ์', department: 'เจ้าหน้าที่บริหารงานทั่วไป', role: 'user', email: '' },
    { id: '002610', name: 'น.ส. เสาวลักษณ์ เจริญสวัสดิ์', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '003308', name: 'น.ส. วิมลภัทร์ โพธิ์ปริสุทธิ์', department: 'เจ้าหน้าที่บริหารงานทั่วไป', role: 'user', email: '' },
    { id: '003613', name: 'น.ส. อัญชลี วงศ์ใหญ่', department: 'พยาบาล', role: 'user', email: '' },
    { id: '003917', name: 'นาง พิมพ์สิรี กุลณัฐโภคิน', department: 'พยาบาล', role: 'user', email: '' },
    { id: '004129', name: 'นาง นันทนา สุขสมนิรันดร', department: 'พยาบาล', role: 'user', email: '' },
    { id: '004438', name: 'น.ส. กษมา ดุจเพ็ญ', department: 'เจ้าหน้าที่บริหารงานทั่วไป', role: 'user', email: '' },
    { id: '004734', name: 'น.ส. นฤมล เกียรติศิริกุล', department: 'พยาบาล', role: 'user', email: '' },
    { id: '005311', name: 'น.ส. ศกุณา เกิดเอนก', department: 'ผู้ปฏิบัติงานบริหาร', role: 'user', email: '' },
    { id: '007931', name: 'น.ส. วิมลรัตน์ ชูรักษา', department: 'พยาบาล', role: 'user', email: '' },
    { id: '010262', name: 'น.ส. นลิน เอี่ยมทัพ', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '010268', name: 'น.ส. ณัฐภรณ์ เกิดลอย', department: 'นักบริหารความเสี่ยง', role: 'user', email: '' },
    { id: '010291', name: 'น.ส. พิมพ์รัตน์ ชาญปรีชญา', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '010363', name: 'น.ส. นิภาพร จีนไม้', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '010427', name: 'นาง ศิริลักษณ์ เกี่ยวข้อง', department: 'นักวิเคราะห์นโยบายและแผน', role: 'user', email: '' },
    { id: '010480', name: 'นาง รังสิมา เกียรติยุทธชาติ', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '011587', name: 'น.ส. วิภาวี จำนงค์พลี', department: 'พยาบาล', role: 'user', email: '' },
    { id: '011652', name: 'น.ส. รุจิลาภา จิรภาสคูณบุญ', department: 'เจ้าหน้าที่บริหารงานทั่วไป', role: 'user', email: '' },
    { id: '014151', name: 'น.ส. มะลิวัลย์ แสงห้าว', department: 'นักบริหารความเสี่ยง', role: 'user', email: '' },
    { id: '015467', name: 'น.ส. อังคณา ประการะโพธิ์', department: 'ผู้ปฏิบัติงานบริหาร', role: 'admin', email: '' },
    { id: '020256', name: 'น.ส. ชมพูนุช เรืองประภาวุฒิ', department: 'นักสังคมสงเคราะห์', role: 'user', email: '' },
    { id: '020482', name: 'นาย ธนพล จันทรพร', department: 'เจ้าหน้าที่บริหารงานทั่วไป', role: 'superadmin', email: 'jarbtanapol@gmail.com' },
    { id: '022655', name: 'น.ส. สมหมาย กุมผัน', department: 'พยาบาล', role: 'user', email: '' },
    { id: '029744', name: 'นาย ทศพล อินทจักร', department: 'นักวิชาการพัฒนาคุณภาพ', role: 'user', email: '' },
    { id: '029761', name: 'น.ส. รัตติกร เสนเอี่ยม', department: 'นักบริหารความเสี่ยง', role: 'user', email: '' }
  ];

  /* ==========================================================================
     2. APPLICATION STATE
     ========================================================================== */
  const state = {
    currentUser: null,
    users: [],
    documents: [],
    systemSortOrder: 'date-desc',
    serverApiVersion: null,

    activeMode: 'inbox',        // 'inbox' | 'manage-docs' | 'manage-users'
    inboxTab: 'unread',         // 'unread' | 'read' | 'all'
    manageSubTab: 'docs',       // 'docs' | 'staff'

    isSyncing: false,
    syncPromise: null,
    lastSyncAt: 0,
    lastSyncOkAt: 0,

    openedDocIds: new Set(),
    busyDialogs: new Set(),
    confirmResolver: null,

    // Document Viewer state
    viewingDocId: null,
    viewingAttachmentIndex: 0,
    activeBlobUrls: [],
    viewerLoadToken: 0,
    viewerLoadTimer: null,

    // Document Form (Create / Edit) state
    editingDocId: '',
    draftAttachments: [],       // [{ id, name, url, driveFileId, mimeType, size, kind: 'drive'|'link'|'local-file', file?: File }]
    selectedRecipientIds: new Set(),
    docFormInitialSnapshot: '',
    isConfirmingDiscard: false,
    dateFieldErrors: { start: '', end: '' },

    // Tracking Modals state
    trackingDocId: null,
    docTrackTab: 'unread',      // 'unread' | 'read'
    trackingPersonId: null,
    personTrackTab: 'unread',   // 'unread' | 'read'
  };

  /* ==========================================================================
     3. CORE UTILITIES
     ========================================================================== */
  const $ = (id) => document.getElementById(id);
  const on = (elOrId, evt, fn) => {
    const el = typeof elOrId === 'string' ? $(elOrId) : elOrId;
    if (el) el.addEventListener(evt, fn);
  };

  const debounce = (fn, wait = 120) => {
    let timer = null;
    return (...args) => {
      clearTimeout(timer);
      timer = setTimeout(() => fn(...args), wait);
    };
  };

  const formatCreatedBy = (raw) => {
    const s = String(raw || '').trim();
    if (!s) return '';
    const m = s.match(/^([^\s(]+)\s*\((.+)\)$/);
    if (m) return m[2].trim();
    const u = state.users.find(x => normId(x.id) === normId(s));
    return u ? u.name : s;
  };

  const escapeHtml = (val) => {
    if (val === null || val === undefined) return '';
    return String(val)
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  };

  const pad2 = (n) => String(n).padStart(2, '0');
  const toYMD = (d) => `${d.getFullYear()}-${pad2(d.getMonth() + 1)}-${pad2(d.getDate())}`;
  const nowStamp = () => {
    const d = new Date();
    return `${toYMD(d)} ${pad2(d.getHours())}:${pad2(d.getMinutes())}:${pad2(d.getSeconds())}`;
  };

  /** Normalize Staff IDs so "826" and "000826" always match cleanly */
  const normId = (raw) => {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s.toLowerCase();
  };

  const padStaffId = (raw) => {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    return (/^\d+$/.test(s) && s.length < 6) ? s.padStart(6, '0') : s;
  };

  const canonicalId = (raw) => {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!s) return '';
    const k = normId(s);
    const u = state.users.find(x => normId(x.id) === k);
    return u ? u.id : padStaffId(s);
  };

  const parseIdList = (val) => {
    const raw = Array.isArray(val) ? val : String(val || '').split(',');
    const out = [];
    const seen = new Set();
    raw.forEach(item => {
      const s = String(item === null || item === undefined ? '' : item).trim();
      if (!s || s.toLowerCase() === 'all') return;
      const cid = canonicalId(s);
      const k = normId(cid);
      if (!k || seen.has(k)) return;
      seen.add(k);
      out.push(cid);
    });
    return out;
  };

  const normalizeRole = (raw) => {
    const r = String(raw || 'user').trim().toLowerCase().replace(/[\s_-]+/g, '');
    if (r === 'superadmin') return 'superadmin';
    if (r === 'admin') return 'admin';
    return 'user';
  };

  const normalizePriority = (raw) => {
    const p = String(raw || 'ปกติ').trim();
    if (p === 'ด่วนที่สุด') return 'ด่วนที่สุด';
    if (p === 'ด่วน' || p === 'ด่วนมาก') return 'ด่วน';
    return 'ปกติ';
  };

  const inferDocType = (titleRaw) => {
    const t = String(titleRaw || '').trim();
    if (/^คำสั่ง/.test(t)) return 'คำสั่ง';
    if (/^ประกาศ/.test(t)) return 'ประกาศ';
    if (/^บันทึก/.test(t)) return 'บันทึกข้อความ';
    if (/^(ระเบียบ|ข้อบังคับ)/.test(t)) return 'ระเบียบ/ข้อบังคับ';
    if (/เวียน/.test(t)) return 'หนังสือเวียน';
    return 'หนังสือเวียน';
  };

  const normalizeDate = (val) => {
    if (!val) return '';
    if (val instanceof Date) return isNaN(val.getTime()) ? '' : toYMD(val);
    const s = String(val).trim();
    if (!s) return '';

    let m = s.match(/^Date\((\d{4}),\s*(\d{1,2}),\s*(\d{1,2})/);
    if (m) return `${m[1]}-${pad2(Number(m[2]) + 1)}-${pad2(m[3])}`;

    m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})(.*)$/);
    if (m) {
      const rest = m[4] || '';
      if (/(Z|[+-]\d{2}:?\d{2})$/.test(rest)) {
        const d = new Date(s);
        if (!isNaN(d.getTime())) return toYMD(d);
      }
      let y = Number(m[1]);
      if (y > 2400) y -= 543;
      return `${y}-${pad2(m[2])}-${pad2(m[3])}`;
    }

    m = s.match(/^(\d{1,2})\/(\d{1,2})\/(\d{4})/);
    if (m) {
      let y = Number(m[3]);
      if (y > 2400) y -= 543;
      return `${y}-${pad2(m[2])}-${pad2(m[1])}`;
    }

    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      if (d.getFullYear() > 2400) d.setFullYear(d.getFullYear() - 543);
      return toYMD(d);
    }
    return '';
  };

  const ymdToDate = (ymd) => {
    if (!ymd) return null;
    const [y, m, d] = ymd.split('-').map(Number);
    return new Date(y, m - 1, d);
  };

  const daysUntil = (val) => {
    const d = ymdToDate(normalizeDate(val));
    if (!d) return null;
    const today = new Date();
    today.setHours(0, 0, 0, 0);
    return Math.round((d.getTime() - today.getTime()) / 86400000);
  };

  const toTimestamp = (val) => {
    if (!val) return 0;
    const clean = String(val).trim();
    const direct = new Date(clean.replace(/^(\d{4}-\d{2}-\d{2}) (\d{2}:\d{2})/, '$1T$2')).getTime();
    if (!isNaN(direct)) return direct;
    const d = ymdToDate(normalizeDate(clean));
    return d ? d.getTime() : 0;
  };

  const formatThaiDate = (val) => {
    const ymd = normalizeDate(val);
    if (!ymd) return 'ไม่กำหนดวันสิ้นสุด';
    const [y, m, d] = ymd.split('-').map(Number);
    return `${d} ${THAI_MONTHS[m - 1]} ${y + 543}`;
  };

  /** Convert 'YYYY-MM-DD' to 'DD/MM/BBBB' (Buddhist Era) */
  const formatDDMMYYYY = (val) => {
    const ymd = normalizeDate(val);
    if (!ymd) return '';
    const [y, m, d] = ymd.split('-').map(Number);
    return `${pad2(d)}/${pad2(m)}/${y + 543}`;
  };

  /** Parse 'DD/MM/YYYY' (BE or CE) or 'YYYY-MM-DD' -> 'YYYY-MM-DD', '' if blank, or null if invalid */
  const parseDDMMYYYY = (raw) => {
    const s = String(raw === null || raw === undefined ? '' : raw).trim();
    if (!s) return '';

    let day, month, year;
    let m = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{4})$/);
    if (m) {
      day = Number(m[1]);
      month = Number(m[2]);
      year = Number(m[3]);
    } else {
      m = s.match(/^(\d{4})[\/\-](\d{1,2})[\/\-](\d{1,2})$/);
      if (!m) return null;
      year = Number(m[1]);
      month = Number(m[2]);
      day = Number(m[3]);
    }

    if (year >= 2400) year -= 543;
    if (year < 1900 || year > 2200 || month < 1 || month > 12 || day < 1 || day > 31) return null;

    const check = new Date(year, month - 1, day);
    if (check.getFullYear() !== year || check.getMonth() !== month - 1 || check.getDate() !== day) {
      return null;
    }
    return `${year}-${pad2(month)}-${pad2(day)}`;
  };

  const formatThaiDateTime = (val) => {
    const s = String(val || '').trim();
    if (!s) return '-';
    const m = s.match(/^(\d{4}-\d{1,2}-\d{1,2})[ T](\d{1,2}):(\d{2})/);
    if (m && !/(Z|[+-]\d{2}:?\d{2})$/.test(s)) {
      return `${formatThaiDate(m[1])} ${pad2(m[2])}:${m[3]} น.`;
    }
    const d = new Date(s);
    if (!isNaN(d.getTime())) {
      return `${formatThaiDate(toYMD(d))} ${pad2(d.getHours())}:${pad2(d.getMinutes())} น.`;
    }
    return formatThaiDate(s);
  };

  const formatBytes = (bytes) => {
    const n = Number(bytes || 0);
    if (!n) return '';
    if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
    return `${(n / (1024 * 1024)).toFixed(1)} MB`;
  };

  const meId = () => (state.currentUser ? state.currentUser.id : '');
  const isSuperAdmin = () => Boolean(state.currentUser && state.currentUser.role === 'superadmin');
  const canManageDocs = () => Boolean(state.currentUser && (state.currentUser.role === 'admin' || state.currentUser.role === 'superadmin'));

  const showToast = (message, tone = 'info', duration = 4200) => {
    const wrap = $('toast-container');
    if (!wrap) return;

    const item = document.createElement('div');
    item.setAttribute('role', tone === 'error' ? 'alert' : 'status');

    let palette = 'bg-white border-slate-200 text-slate-800';
    let icon = 'fa-circle-info text-brand-600';
    if (tone === 'success') {
      palette = 'bg-emerald-50 border-emerald-300 text-emerald-950';
      icon = 'fa-circle-check text-emerald-600';
    } else if (tone === 'warning') {
      palette = 'bg-amber-50 border-amber-300 text-amber-950';
      icon = 'fa-circle-exclamation text-amber-600';
      duration = Math.max(duration, 5500);
    } else if (tone === 'error') {
      palette = 'bg-rose-50 border-rose-300 text-rose-950';
      icon = 'fa-triangle-exclamation text-rose-600';
      duration = Math.max(duration, 6500);
    }

    item.className = `toast-item px-4 py-3 border flex items-start gap-3 text-sm font-medium cursor-pointer ${palette}`;
    item.innerHTML = `
      <i class="fa-solid ${icon} text-lg mt-0.5 shrink-0" aria-hidden="true"></i>
      <div class="flex-1 leading-snug">${escapeHtml(message)}</div>
      <button type="button" class="text-slate-400 hover:text-slate-600 min-h-0 p-0.5" aria-label="ปิดการแจ้งเตือน">
        <i class="fa-solid fa-xmark" aria-hidden="true"></i>
      </button>
    `;

    item.addEventListener('click', () => item.remove());
    wrap.appendChild(item);
    while (wrap.children.length > 4) wrap.firstElementChild.remove();

    setTimeout(() => {
      if (item.parentNode) {
        item.style.opacity = '0';
        item.style.transition = 'opacity 0.2s ease';
        setTimeout(() => item.remove(), 220);
      }
    }, duration);
  };

  const copyText = async (text) => {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      try {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.select();
        const ok = document.execCommand('copy');
        ta.remove();
        return ok;
      } catch {
        return false;
      }
    }
  };

  const downloadCsv = (filename, rows) => {
    const esc = (cell) => {
      let s = String(cell === null || cell === undefined ? '' : cell);
      if (/^[=+\-@]/.test(s)) s = `'${s}`;
      return /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
    };
    const csv = rows.map(r => r.map(esc).join(',')).join('\r\n');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 2000);
  };

  const fileToDataUrl = (file) => new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('ไม่สามารถอ่านไฟล์ได้'));
    reader.readAsDataURL(file);
  });

  /* ==========================================================================
     4. NATIVE <dialog> HELPERS & LIGHT-DISMISS FALLBACK
     ========================================================================== */
  const openDialog = (id) => {
    const dlg = $(id);
    if (!dlg || typeof dlg.showModal !== 'function') return;
    if (!dlg.open) {
      dlg.returnValue = '';
      dlg.showModal();
    }
  };

  const serializeDocFormSnapshot = () => JSON.stringify({
    title: ($('doc-form-title')?.value || '').trim(),
    docType: $('doc-form-type')?.value || '',
    summary: ($('doc-form-summary')?.value || '').trim(),
    priority: (document.querySelector('input[name="docPriority"]:checked') || {}).value || 'ปกติ',
    startDisp: ($('doc-form-start-date-display')?.value || '').trim(),
    endDisp: ($('doc-form-end-date-display')?.value || '').trim(),
    extName: ($('ext-link-name')?.value || '').trim(),
    extUrl: ($('ext-link-url')?.value || '').trim(),
    targetType: (document.querySelector('input[name="docTargetType"]:checked') || {}).value || 'all',
    recipients: Array.from(state.selectedRecipientIds).sort(),
    attachments: state.draftAttachments.map(a => `${a.kind}:${a.id}:${a.name}:${a.url}`)
  });

  const isDocFormDirty = () => Boolean(
    $('dialog-doc-form')?.open &&
    state.docFormInitialSnapshot &&
    serializeDocFormSnapshot() !== state.docFormInitialSnapshot
  );

  const requestCloseDocForm = async () => {
    if (state.busyDialogs.has('dialog-doc-form')) {
      showToast('กรุณารอให้ระบบบันทึกข้อมูลเสร็จสิ้นก่อน', 'warning');
      return;
    }
    if (!isDocFormDirty()) {
      closeDialog('dialog-doc-form', { force: true });
      return;
    }
    if (state.isConfirmingDiscard) return;
    state.isConfirmingDiscard = true;
    try {
      const discard = await confirmModal({
        title: 'ละทิ้งข้อมูลที่กรอกค้างไว้?',
        message: 'ท่านมีข้อมูลหรือไฟล์แนบที่ยังไม่ได้บันทึก หากปิดหน้าต่างนี้ข้อมูลที่แก้ไขจะสูญหาย',
        confirmText: 'ละทิ้งและปิดหน้าต่าง',
        tone: 'danger'
      });
      if (discard) {
        state.docFormInitialSnapshot = '';
        closeDialog('dialog-doc-form', { force: true });
      }
    } finally {
      state.isConfirmingDiscard = false;
    }
  };

  const closeDialog = (id, { force = false } = {}) => {
    const dlg = $(id);
    if (!dlg || !dlg.open) return;
    if (!force && state.busyDialogs.has(id)) {
      showToast('กรุณารอให้ระบบบันทึกข้อมูลเสร็จสิ้นก่อน', 'warning');
      return;
    }
    if (!force && id === 'dialog-doc-form' && isDocFormDirty()) {
      requestCloseDocForm();
      return;
    }
    dlg.close();
  };

  const setupDialogs = () => {
    document.querySelectorAll('dialog.app-dialog').forEach(dlg => {
      dlg.addEventListener('cancel', (e) => {
        if (state.busyDialogs.has(dlg.id)) {
          e.preventDefault();
          showToast('กรุณารอให้ระบบบันทึกข้อมูลเสร็จสิ้นก่อน', 'warning');
        } else if (dlg.id === 'dialog-doc-form' && isDocFormDirty()) {
          e.preventDefault();
          requestCloseDocForm();
        }
      });

      dlg.addEventListener('close', () => {
        dlg.returnValue = '';
        if (dlg.id === 'dialog-viewer') cleanupViewerMedia();
        if (dlg.id === 'dialog-doc-form') state.docFormInitialSnapshot = '';
        if (dlg.id === 'dialog-confirm' && state.confirmResolver) {
          const resolve = state.confirmResolver;
          state.confirmResolver = null;
          resolve(false);
        }
      });
    });

    // Fallback for browsers without declarative <dialog closedby="any"> support (e.g. Safari)
    if (typeof HTMLDialogElement !== 'undefined' && !('closedBy' in HTMLDialogElement.prototype)) {
      const isOutside = (e, dialog) => {
        const r = dialog.getBoundingClientRect();
        return e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom;
      };
      document.querySelectorAll('dialog[closedby="any"]').forEach(dialog => {
        let pressedOutside = false;
        dialog.addEventListener('pointerdown', (e) => {
          pressedOutside = e.target === dialog && isOutside(e, dialog);
        });
        dialog.addEventListener('pointerup', (e) => {
          if (pressedOutside && e.target === dialog && isOutside(e, dialog) && !state.busyDialogs.has(dialog.id)) {
            dialog.close();
          }
          pressedOutside = false;
        });
      });
    }

    document.querySelectorAll('[data-close-dialog]').forEach(btn => {
      btn.addEventListener('click', () => closeDialog(btn.getAttribute('data-close-dialog')));
    });
  };

  const confirmModal = ({ title, message, confirmText = 'ยืนยัน', tone = 'danger' }) => new Promise(resolve => {
    if (state.confirmResolver) state.confirmResolver(false);
    $('confirm-dialog-title').textContent = title;
    $('confirm-dialog-message').textContent = message;
    const acceptBtn = $('confirm-accept-btn');
    const iconBox = $('confirm-dialog-icon');
    acceptBtn.textContent = confirmText;

    if (tone === 'danger') {
      acceptBtn.className = 'px-5 py-2.5 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-semibold text-sm cursor-pointer shadow-sm';
      iconBox.className = 'w-11 h-11 rounded-xl bg-rose-100 text-rose-600 flex items-center justify-center text-lg shrink-0';
      iconBox.innerHTML = '<i class="fa-solid fa-triangle-exclamation" aria-hidden="true"></i>';
    } else {
      acceptBtn.className = 'px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm cursor-pointer shadow-sm';
      iconBox.className = 'w-11 h-11 rounded-xl bg-brand-50 text-brand-600 flex items-center justify-center text-lg shrink-0';
      iconBox.innerHTML = '<i class="fa-solid fa-circle-question" aria-hidden="true"></i>';
    }

    state.confirmResolver = resolve;
    openDialog('dialog-confirm');
  });

  /* ==========================================================================
     5. LOCAL CACHE & OFFLINE ACKNOWLEDGEMENT QUEUE
     ========================================================================== */
  const readJson = (key, fallback) => {
    try {
      const raw = localStorage.getItem(key);
      return raw ? JSON.parse(raw) : fallback;
    } catch {
      return fallback;
    }
  };

  const writeJson = (key, val) => {
    try {
      localStorage.setItem(key, JSON.stringify(val));
    } catch (e) {
      console.warn('Storage warning:', key, e);
    }
  };

  const cleanLegacyStorage = () => {
    [
      'HQD_APP_DATA_V1', 'HQD_APP_DATA_V2', 'HQD_DOC_FILES_V1',
      'HQD_USER_ROLE_OVERRIDES_V1', 'HQD_DELETED_DOC_IDS_V1', 'HQD_DELETED_DOC_IDS_V2'
    ].forEach(k => {
      try { localStorage.removeItem(k); } catch { /* ignore */ }
    });
  };

  const saveSession = (user, remember = true) => {
    const safe = user ? { id: user.id, name: user.name, department: user.department, role: user.role, email: user.email || '' } : null;
    try {
      localStorage.removeItem(CONFIG.STORAGE_SESSION);
      sessionStorage.removeItem(CONFIG.STORAGE_SESSION);
      if (safe) {
        (remember ? localStorage : sessionStorage).setItem(CONFIG.STORAGE_SESSION, JSON.stringify(safe));
      }
    } catch { /* ignore */ }
  };

  const loadSession = () => {
    try {
      const raw = localStorage.getItem(CONFIG.STORAGE_SESSION) || sessionStorage.getItem(CONFIG.STORAGE_SESSION);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  };

  const isRememberedSession = () => {
    try {
      return localStorage.getItem(CONFIG.STORAGE_SESSION) !== null || sessionStorage.getItem(CONFIG.STORAGE_SESSION) === null;
    } catch {
      return true;
    }
  };

  const loadOpenedDocs = (userId) => {
    const map = readJson(CONFIG.STORAGE_OPENED, {});
    state.openedDocIds = new Set(userId && Array.isArray(map[userId]) ? map[userId] : []);
  };

  const markDocOpened = (docId) => {
    const uid = meId();
    if (!uid || !docId) return;
    state.openedDocIds.add(docId);
    const map = readJson(CONFIG.STORAGE_OPENED, {});
    const set = new Set(Array.isArray(map[uid]) ? map[uid] : []);
    set.add(docId);
    map[uid] = Array.from(set).slice(-400);
    writeJson(CONFIG.STORAGE_OPENED, map);
  };

  const getPendingAcks = () => {
    const list = readJson(CONFIG.STORAGE_PENDING_ACKS, []);
    const now = Date.now();
    return (Array.isArray(list) ? list : []).filter(a => a && a.docId && a.userId && (now - (a.queuedAt || 0) < CONFIG.PENDING_ACK_TTL_MS));
  };

  const queuePendingAck = (docId, userId, ackAt) => {
    const list = getPendingAcks().filter(a => !(a.docId === docId && normId(a.userId) === normId(userId)));
    list.push({ docId, userId, ackAt, queuedAt: Date.now() });
    writeJson(CONFIG.STORAGE_PENDING_ACKS, list);
  };

  const clearPendingAck = (docId, userId) => {
    const list = getPendingAcks().filter(a => !(a.docId === docId && normId(a.userId) === normId(userId)));
    writeJson(CONFIG.STORAGE_PENDING_ACKS, list);
  };

  const mergePendingAcks = () => {
    const pending = getPendingAcks();
    pending.forEach(p => {
      const doc = state.documents.find(d => d.id === p.docId);
      if (!doc) return;
      const cid = canonicalId(p.userId);
      if (!doc.acknowledgedUsers.some(u => normId(u) === normId(cid))) {
        doc.acknowledgedUsers.push(cid);
      }
      if (!doc.acknowledgedDetails[cid]) {
        doc.acknowledgedDetails[cid] = p.ackAt;
      }
    });
  };

  const saveCache = () => {
    writeJson(CONFIG.STORAGE_CACHE, {
      users: state.users,
      documents: state.documents,
      systemSortOrder: state.systemSortOrder,
      serverApiVersion: state.serverApiVersion,
      savedAt: Date.now()
    });
  };

  /* ==========================================================================
     6. DATA NORMALIZATION (Supports v4 & Legacy GAS Gracefully)
     ========================================================================== */
  const ensureBootstrapSuperAdmin = (users) => {
    if (!users.length) return users;
    const hasSuper = users.some(u => u.role === 'superadmin');
    if (!hasSuper) {
      const target = users.find(u => normId(u.id) === normId(CONFIG.BOOTSTRAP_SUPERADMIN_ID));
      if (target) target.role = 'superadmin';
    }
    return users;
  };

  const repairShiftedLegacyUser = (raw, apiVersion) => {
    if (!raw || apiVersion >= 4) return raw;
    const maybeRole = String(raw.department || '').trim().toLowerCase();
    const maybeName = String(raw.pin || '').trim();
    if (['user', 'admin', 'superadmin'].includes(maybeRole) && maybeName && !/^\d+$/.test(maybeName)) {
      return {
        id: raw.id,
        name: maybeName,
        department: raw.name || '',
        role: maybeRole,
        email: raw.role || ''
      };
    }
    return raw;
  };

  const normalizeUser = (u) => {
    if (!u) return null;
    const id = padStaffId(u.id);
    if (!id) return null;
    return {
      id,
      name: String(u.name || '').trim() || `รหัส ${id}`,
      department: String(u.department || '').trim() || 'ไม่ระบุ',
      role: normalizeRole(u.role),
      email: String(u.email || '').trim()
    };
  };

  const extractLegacyLinkFromTitle = (rawTitle, rawUrl) => {
    let title = String(rawTitle || '').trim();
    let url = String(rawUrl || '').trim();
    const m = title.match(/\s*\((https?:\/\/[^)\s]+)\)/);
    if (m) {
      if (!url) url = m[1];
      title = title.replace(m[0], '').trim();
    }
    return { title, url };
  };

  const normalizeDoc = (raw) => {
    if (!raw || !raw.id) return null;
    const id = String(raw.id).trim();
    const { title, url: legacyUrl } = extractLegacyLinkFromTitle(raw.title, raw.fileUrl);

    let attachments = Array.isArray(raw.attachments) ? raw.attachments.filter(a => a && a.url).map((a, idx) => ({
      id: String(a.id || `att_${idx}`),
      name: String(a.name || `ไฟล์แนบ ${idx + 1}`).trim(),
      url: String(a.url).trim(),
      driveFileId: String(a.driveFileId || ''),
      mimeType: String(a.mimeType || ''),
      size: Number(a.size || 0),
      kind: a.kind === 'link' ? 'link' : (a.driveFileId || /drive\.google\.com\/file/.test(String(a.url)) ? 'drive' : 'link'),
      clientRef: a.clientRef ? String(a.clientRef) : ''
    })) : [];

    if (attachments.length === 0 && legacyUrl) {
      attachments = [{
        id: 'att_legacy_0',
        name: String(raw.fileName || title || 'เอกสารแนบ').trim(),
        url: legacyUrl,
        driveFileId: '',
        mimeType: String(raw.fileMime || ''),
        size: 0,
        kind: /drive\.google\.com\/file/.test(legacyUrl) ? 'drive' : 'link'
      }];
    }

    const aud = String(raw.targetAudience || '').trim();
    const isAll = String(raw.targetType || '').toLowerCase() === 'all' ||
      aud.toLowerCase() === 'all' ||
      (!raw.targetType && !aud && (!Array.isArray(raw.targetUsers) || raw.targetUsers.length === 0));

    const targetUsers = isAll ? [] : parseIdList(Array.isArray(raw.targetUsers) && raw.targetUsers.length ? raw.targetUsers : aud);
    const acknowledgedUsers = parseIdList(raw.acknowledgedUsers !== undefined ? raw.acknowledgedUsers : raw.readStatus);

    const acknowledgedDetails = {};
    if (raw.acknowledgedDetails && typeof raw.acknowledgedDetails === 'object') {
      Object.keys(raw.acknowledgedDetails).forEach(k => {
        const cid = canonicalId(k);
        if (cid) acknowledgedDetails[cid] = String(raw.acknowledgedDetails[k] || '');
      });
    }

    return {
      id,
      title: title || 'หนังสือเวียน',
      docType: String(raw.docType || inferDocType(title)).trim(),
      priority: normalizePriority(raw.priority || raw.urgencyLevel),
      summary: String(raw.summary || '').trim(),
      startDate: normalizeDate(raw.startDate),
      endDate: normalizeDate(raw.endDate),
      targetType: isAll ? 'all' : 'specific',
      targetUsers,
      attachments,
      acknowledgedUsers,
      acknowledgedDetails,
      createdBy: String(raw.createdBy || '').trim(),
      createdAt: String(raw.createdAt || ''),
      clientRef: attachments[0] && attachments[0].clientRef ? attachments[0].clientRef : ''
    };
  };

  const loadInitialState = () => {
    cleanLegacyStorage();
    const cached = readJson(CONFIG.STORAGE_CACHE, null);
    if (cached && Array.isArray(cached.users) && cached.users.length > 0) {
      state.users = ensureBootstrapSuperAdmin(cached.users.map(normalizeUser).filter(Boolean));
    } else {
      state.users = ensureBootstrapSuperAdmin(DEFAULT_USERS_SEED.map(normalizeUser));
    }

    if (cached && Array.isArray(cached.documents)) {
      state.documents = cached.documents.map(normalizeDoc).filter(Boolean);
    }
    if (cached && cached.systemSortOrder) {
      state.systemSortOrder = cached.systemSortOrder;
    }
    if (cached && cached.serverApiVersion) {
      state.serverApiVersion = cached.serverApiVersion;
    }

    mergePendingAcks();

    const sess = loadSession();
    if (sess && sess.id) {
      const matched = state.users.find(u => normId(u.id) === normId(sess.id));
      state.currentUser = matched || normalizeUser(sess);
      loadOpenedDocs(state.currentUser.id);
      const savedMode = sessionStorage.getItem(CONFIG.STORAGE_MODE) || 'inbox';
      state.activeMode = sanitizeModeForUser(savedMode);
    }
  };

  const sanitizeModeForUser = (mode) => {
    if (!state.currentUser) return 'inbox';
    if (mode === 'manage-users' && isSuperAdmin()) return 'manage-users';
    if (mode === 'manage-docs' && canManageDocs()) return 'manage-docs';
    return 'inbox';
  };

  /* ==========================================================================
     7. GOOGLE APPS SCRIPT API & TWO-WAY SYNC
     ========================================================================== */
  class GasError extends Error {
    constructor(message, { network = false } = {}) {
      super(message);
      this.network = network;
    }
  }

  const getGasApiUrl = () => {
    try {
      const saved = String(localStorage.getItem(CONFIG.STORAGE_GAS_URL) || '').trim();
      if (/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(saved)) {
        return saved;
      }
    } catch { /* ignore */ }
    return CONFIG.GAS_API_URL;
  };

  const apiPost = async (action, payload = {}, { timeout = CONFIG.REQUEST_TIMEOUT_MS, url = '' } = {}) => {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeout);
    try {
      const res = await fetch(url || getGasApiUrl(), {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, actorId: meId(), ...payload }),
        redirect: 'follow',
        signal: controller.signal
      });
      if (!res.ok) {
        throw new GasError(`เซิร์ฟเวอร์ตอบกลับผิดพลาด (HTTP ${res.status})`, { network: true });
      }
      const text = await res.text();
      try {
        return JSON.parse(text);
      } catch {
        throw new GasError('รูปแบบข้อมูลตอบกลับจาก Google Apps Script ไม่ถูกต้อง', { network: true });
      }
    } catch (err) {
      if (err instanceof GasError) throw err;
      if (err && err.name === 'AbortError') {
        throw new GasError('การเชื่อมต่อใช้เวลานานเกินกำหนด (Timeout)', { network: true });
      }
      throw new GasError('การเชื่อมต่อเครือข่ายหรือ Redirect ขัดข้อง', { network: true });
    } finally {
      clearTimeout(timer);
    }
  };

  const updateSyncUi = (status, customText) => {
    const dot = $('sync-indicator-dot');
    const text = $('sync-status-text');
    const loginHint = $('login-sync-hint');
    const pendingCount = getPendingAcks().length;

    if (dot && text) {
      if (status === 'syncing') {
        dot.className = 'w-2.5 h-2.5 rounded-full sync-dot-busy shrink-0';
        text.textContent = 'กำลังซิงค์...';
      } else if (status === 'ok') {
        dot.className = `w-2.5 h-2.5 rounded-full ${pendingCount ? 'bg-amber-500' : 'bg-emerald-500'} shrink-0`;
        text.textContent = customText || (pendingCount ? `รอส่ง ${pendingCount} รายการ` : 'ซิงค์ล่าสุดแล้ว');
      } else {
        dot.className = 'w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0';
        text.textContent = customText || 'ออฟไลน์';
      }
    }

    if (loginHint && status === 'ok') {
      loginHint.innerHTML = `<span class="w-2 h-2 rounded-full bg-emerald-500"></span><span>ซิงค์รายชื่อบุคลากร ${state.users.length} ท่านพร้อมใช้งาน</span>`;
    }
  };

  const flushPendingAcks = async () => {
    const queue = getPendingAcks();
    for (const item of queue) {
      try {
        const res = await apiPost('acknowledge', {
          docId: item.docId,
          userId: item.userId,
          ackAt: item.ackAt,
          actorId: item.userId
        });
        if ((res && res.status === 'success') || (res && /ไม่พบรหัสเอกสาร/.test(String(res.message || '')))) {
          clearPendingAck(item.docId, item.userId);
        }
      } catch {
        break;
      }
    }
  };

  const syncWithServer = ({ force = false } = {}) => {
    if (state.isSyncing) return state.syncPromise;
    if (!force && Date.now() - state.lastSyncAt < CONFIG.MIN_SYNC_GAP_MS) {
      return Promise.resolve(true);
    }

    state.isSyncing = true;
    state.lastSyncAt = Date.now();
    updateSyncUi('syncing');

    state.syncPromise = (async () => {
      let ok = false;
      try {
        if (navigator.onLine !== false) {
          await flushPendingAcks();
          const res = await apiPost('getAppData');
          if (res && res.status === 'success' && res.data) {
            const apiVersion = Number(res.version || 3);
            state.serverApiVersion = apiVersion;

            if (Array.isArray(res.data.users) && res.data.users.length > 0) {
              state.users = ensureBootstrapSuperAdmin(
                res.data.users.map(u => normalizeUser(repairShiftedLegacyUser(u, apiVersion))).filter(Boolean)
              );
            }

            if (Array.isArray(res.data.docs)) {
              const prevAckMap = new Map(state.documents.map(d => [d.id, d.acknowledgedDetails || {}]));
              state.documents = res.data.docs.map(normalizeDoc).filter(Boolean).map(doc => {
                // รักษาเวลาที่รับทราบไว้หากสคริปต์หลังบ้านยังเป็นเวอร์ชันเก่าที่ไม่ได้บันทึกเวลา
                const prevDetails = prevAckMap.get(doc.id);
                if (prevDetails) {
                  Object.keys(prevDetails).forEach(uid => {
                    if (!doc.acknowledgedDetails[uid] && doc.acknowledgedUsers.some(x => normId(x) === normId(uid))) {
                      doc.acknowledgedDetails[uid] = prevDetails[uid];
                    }
                  });
                }
                return doc;
              });
              mergePendingAcks();
            }

            if (res.data.config && res.data.config.documentSortOrder) {
              state.systemSortOrder = res.data.config.documentSortOrder;
            }
            ok = true;
          }
        }
      } catch (err) {
        console.warn('Sync warning:', err.message);
      } finally {
        state.isSyncing = false;
      }

      if (ok) {
        state.lastSyncOkAt = Date.now();
        reconcileCurrentUser();
        saveCache();
        renderActiveWorkspace();
        refreshOpenTrackingModals();
        updateSyncUi('ok');
      } else {
        updateSyncUi('error', navigator.onLine === false ? 'ไม่มีอินเทอร์เน็ต' : 'ใช้ข้อมูลในเครื่อง');
      }
      return ok;
    })();

    return state.syncPromise;
  };

  const reconcileCurrentUser = () => {
    if (!state.currentUser) return;
    const found = state.users.find(u => normId(u.id) === normId(state.currentUser.id));
    if (!found) {
      if (state.users.length > 0) {
        showToast('ไม่พบรหัสพนักงานของท่านในระบบปัจจุบัน กรุณาเข้าสู่ระบบใหม่', 'warning');
        logout({ silent: true });
      }
      return;
    }
    const roleChanged = found.role !== state.currentUser.role;
    state.currentUser = { ...found };
    saveSession(found, isRememberedSession());
    if (roleChanged) {
      state.activeMode = sanitizeModeForUser(state.activeMode);
      renderShell();
      showToast(`ระดับสิทธิ์ของท่านอัปเดตเป็น ${ROLE_LABELS[found.role]}`, 'info');
    } else {
      updateHeaderProfile();
    }
  };

  /* ==========================================================================
     8. DOCUMENT STATUS & TRACKING CALCULATIONS
     ========================================================================== */
  const isAssignedTo = (doc, userId) => {
    if (!doc || !userId) return false;
    if (doc.targetType === 'all') return true;
    const k = normId(userId);
    return Array.isArray(doc.targetUsers) && doc.targetUsers.some(id => normId(id) === k);
  };

  const isReadBy = (doc, userId) => {
    if (!doc || !userId) return false;
    const k = normId(userId);
    return Array.isArray(doc.acknowledgedUsers) && doc.acknowledgedUsers.some(id => normId(id) === k);
  };

  const getReadTimestamp = (doc, userId) => {
    if (!doc || !doc.acknowledgedDetails || !userId) return '';
    if (doc.acknowledgedDetails[userId]) return doc.acknowledgedDetails[userId];
    const k = normId(userId);
    const matchKey = Object.keys(doc.acknowledgedDetails).find(key => normId(key) === k);
    return matchKey ? doc.acknowledgedDetails[matchKey] : '';
  };

  const getDocStats = (doc) => {
    const knownUsers = state.users;
    const targetList = doc.targetType === 'all'
      ? knownUsers.map(u => u.id)
      : doc.targetUsers.filter(id => knownUsers.length === 0 || knownUsers.some(u => normId(u.id) === normId(id)));

    const readIds = targetList.filter(id => isReadBy(doc, id));
    const unreadIds = targetList.filter(id => !isReadBy(doc, id));
    const total = targetList.length;
    const readCount = readIds.length;
    const unreadCount = unreadIds.length;
    const percent = total > 0 ? Math.round((readCount / total) * 100) : 0;

    return {
      targetList,
      readIds,
      unreadIds,
      total,
      readCount,
      unreadCount,
      percent,
      isComplete: total > 0 && unreadCount === 0
    };
  };

  /**
   * Compute glow & badge for Personal Inbox (perspective = 'personal')
   * OR Admin Management (perspective = 'admin')
   */
  const computeCardVisualState = (doc, perspective = 'personal') => {
    const stats = getDocStats(doc);
    const done = perspective === 'admin' ? stats.isComplete : isReadBy(doc, meId());

    if (done) {
      return {
        glowClass: 'glow-green',
        stateKey: 'complete',
        badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-200',
        badgeText: perspective === 'admin' ? 'อ่านครบ 100%' : 'อ่านแล้ว',
        stats
      };
    }

    const days = daysUntil(doc.endDate);
    if (days === null) {
      return {
        glowClass: 'glow-none',
        stateKey: 'normal',
        badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
        badgeText: perspective === 'admin' ? `ค้างอ่าน ${stats.unreadCount} คน` : 'รออ่าน',
        stats
      };
    }

    if (days < 0) {
      return {
        glowClass: 'glow-red',
        stateKey: 'overdue',
        badgeClass: 'bg-rose-50 text-rose-800 border-rose-200',
        badgeText: `เกินกำหนด ${Math.abs(days)} วัน`,
        stats
      };
    }

    if (days <= CONFIG.NEAR_DEADLINE_DAYS) {
      return {
        glowClass: 'glow-yellow',
        stateKey: 'due-soon',
        badgeClass: 'bg-amber-50 text-amber-900 border-amber-200',
        badgeText: days === 0 ? 'ครบกำหนดวันนี้' : `เหลืออีก ${days} วัน`,
        stats
      };
    }

    return {
      glowClass: 'glow-none',
      stateKey: 'normal',
      badgeClass: 'bg-slate-100 text-slate-700 border-slate-200',
      badgeText: `เหลือ ${days} วัน`,
      stats
    };
  };

  const sortDocumentsList = (list, mode = 'system') => {
    const rule = mode === 'system' ? (state.systemSortOrder || 'date-desc') : mode;
    const docDateVal = (d) => (d.startDate ? ymdToDate(d.startDate).getTime() : 0) || toTimestamp(d.createdAt);

    return list.slice().sort((a, b) => {
      if (rule === 'priority') {
        const pDiff = (PRIORITY_RANK[b.priority] || 1) - (PRIORITY_RANK[a.priority] || 1);
        if (pDiff !== 0) return pDiff;
        return docDateVal(b) - docDateVal(a);
      }
      if (rule === 'deadline') {
        const da = daysUntil(a.endDate);
        const db = daysUntil(b.endDate);
        if (da === null && db === null) return docDateVal(b) - docDateVal(a);
        if (da === null) return 1;
        if (db === null) return -1;
        return da - db || docDateVal(b) - docDateVal(a);
      }
      if (rule === 'date-asc') {
        return docDateVal(a) - docDateVal(b) || toTimestamp(a.createdAt) - toTimestamp(b.createdAt);
      }
      return docDateVal(b) - docDateVal(a) || toTimestamp(b.createdAt) - toTimestamp(a.createdAt);
    });
  };

  /* ==========================================================================
     9. AUTHENTICATION (Staff ID Only)
     ========================================================================== */
  const setLoginError = (msg = '') => {
    const input = $('login-id');
    const errEl = $('login-error');
    if (!input || !errEl) return;
    if (msg) {
      input.classList.add('input-invalid');
      input.setAttribute('aria-invalid', 'true');
      errEl.innerHTML = `<i class="fa-solid fa-circle-exclamation mr-1.5" aria-hidden="true"></i>${escapeHtml(msg)}`;
      errEl.classList.remove('hidden');
    } else {
      input.classList.remove('input-invalid');
      input.removeAttribute('aria-invalid');
      errEl.textContent = '';
      errEl.classList.add('hidden');
    }
  };

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setLoginError('');
    const input = $('login-id');
    const rawId = input ? input.value.trim() : '';
    const remember = $('login-remember') ? $('login-remember').checked : true;

    if (!rawId) {
      setLoginError('กรุณากรอกรหัสพนักงานของท่าน');
      showToast('กรุณากรอกรหัสพนักงานของท่าน', 'warning');
      if (input) input.focus();
      return;
    }

    const btn = $('login-submit-btn');
    const btnText = $('login-submit-text');
    if (btn) btn.disabled = true;
    if (btnText) btnText.textContent = 'กำลังตรวจสอบ...';

    try {
      if (!state.lastSyncOkAt && navigator.onLine !== false) {
        await syncWithServer({ force: true });
      }

      const found = state.users.find(u => normId(u.id) === normId(rawId));
      if (!found) {
        // ลองซิงค์ซ้ำอีก 1 ครั้งเผื่อเพิ่งถูกเพิ่มชื่อใน Google Sheet
        if (navigator.onLine !== false) {
          await syncWithServer({ force: true });
        }
        const retryFound = state.users.find(u => normId(u.id) === normId(rawId));
        if (!retryFound) {
          const notFoundMsg = `ไม่พบรหัสพนักงาน "${rawId}" ในฐานข้อมูลหน่วยงาน กรุณาตรวจสอบอีกครั้ง`;
          setLoginError(notFoundMsg);
          showToast(notFoundMsg, 'error');
          if (input) input.focus();
          return;
        }
        completeUserLogin(retryFound, remember);
        return;
      }

      completeUserLogin(found, remember);
    } finally {
      if (btn) btn.disabled = false;
      if (btnText) btnText.textContent = 'เข้าสู่ระบบ';
    }
  };

  const completeUserLogin = (user, remember) => {
    state.currentUser = { ...user };
    saveSession(user, remember);
    loadOpenedDocs(user.id);
    state.activeMode = 'inbox';
    state.inboxTab = 'unread';
    sessionStorage.setItem(CONFIG.STORAGE_MODE, 'inbox');

    renderShell();
    syncWithServer({ force: true });
  };

  const logout = ({ silent = false } = {}) => {
    ['dialog-viewer', 'dialog-doc-form', 'dialog-doc-tracking', 'dialog-person-tracking', 'dialog-user-form', 'dialog-confirm']
      .forEach(id => closeDialog(id, { force: true }));

    state.currentUser = null;
    state.openedDocIds = new Set();
    state.activeMode = 'inbox';
    saveSession(null);
    sessionStorage.removeItem(CONFIG.STORAGE_MODE);
    document.title = APP_TITLE;

    if (!silent) showToast('ออกจากระบบเรียบร้อยแล้ว', 'info', 2800);
    renderShell();
  };

  /* ==========================================================================
     10. SHELL & WORKSPACE MODE SWITCHER
     ========================================================================== */
  const updateHeaderProfile = () => {
    if (!state.currentUser) return;
    const u = state.currentUser;
    $('header-user-name').textContent = u.name;
    $('header-user-meta').textContent = `${ROLE_LABELS[u.role]} • ${u.id}`;
    const cleanFirstChar = u.name.replace(/^(นาย|นางสาว|นาง|น\.ส\.|ดร\.|นพ\.|พญ\.)\s*/, '').charAt(0) || 'บ';
    $('header-avatar-initial').textContent = cleanFirstChar;

    // Show upgrade banner to Admin & Super Admin when backend GAS deployment is still < v4
    const banner = $('gas-upgrade-banner');
    if (banner) {
      const outdated = state.serverApiVersion !== null && state.serverApiVersion < 4 && canManageDocs();
      banner.classList.toggle('hidden', !outdated);
    }

    const verBadge = $('gas-version-badge');
    if (verBadge) {
      if (state.serverApiVersion === null) {
        verBadge.textContent = 'รอตรวจสอบเวอร์ชัน';
        verBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-600 border border-slate-200';
      } else if (state.serverApiVersion >= 4) {
        verBadge.textContent = `API v${state.serverApiVersion}.0 พร้อมใช้งาน`;
        verBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200';
      } else {
        verBadge.textContent = 'ตรวจพบสคริปต์เวอร์ชันเก่า (ยังไม่ Deploy New version)';
        verBadge.className = 'px-2.5 py-0.5 rounded-full text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-300';
      }
    }

    const gasInput = $('gas-url-input');
    if (gasInput && document.activeElement !== gasInput) {
      gasInput.value = getGasApiUrl();
    }
  };

  const renderShell = () => {
    const loginSec = $('login-section');
    const mainSec = $('main-section');

    if (!state.currentUser) {
      loginSec.classList.remove('hidden');
      mainSec.classList.add('hidden');
      setLoginError('');
      const form = $('login-form');
      if (form) form.reset();
      const rem = $('login-remember');
      if (rem) rem.checked = true;
      setTimeout(() => { const el = $('login-id'); if (el) el.focus(); }, 40);
      return;
    }

    loginSec.classList.add('hidden');
    mainSec.classList.remove('hidden');
    updateHeaderProfile();

    const showSwitcher = canManageDocs();
    const superOnly = isSuperAdmin();

    const brandText = $('header-brand-text');
    if (brandText) {
      brandText.classList.toggle('md:hidden', showSwitcher);
      brandText.classList.toggle('xl:block', showSwitcher);
    }

    const mobileSubbar = $('mobile-subbar');
    if (mobileSubbar) {
      mobileSubbar.classList.toggle('md:hidden', showSwitcher);
      mobileSubbar.classList.toggle('sm:hidden', !showSwitcher);
    }

    $('workspace-switcher-desktop').classList.toggle('hidden', !showSwitcher);
    $('workspace-switcher-desktop').classList.toggle('md:flex', showSwitcher);
    $('workspace-switcher-mobile').classList.toggle('hidden', !showSwitcher);

    document.querySelectorAll('[data-superadmin-only]').forEach(btn => {
      btn.classList.toggle('hidden', !superOnly);
    });

    switchWorkspaceMode(sanitizeModeForUser(state.activeMode));
  };

  const switchWorkspaceMode = (mode) => {
    const targetMode = sanitizeModeForUser(mode);
    state.activeMode = targetMode;
    sessionStorage.setItem(CONFIG.STORAGE_MODE, targetMode);

    document.querySelectorAll('[data-mode]').forEach(btn => {
      const active = btn.getAttribute('data-mode') === targetMode;
      btn.setAttribute('aria-pressed', String(active));
    });

    $('view-inbox').classList.toggle('hidden', targetMode !== 'inbox');
    $('view-manage-docs').classList.toggle('hidden', targetMode !== 'manage-docs');
    $('view-manage-users').classList.toggle('hidden', targetMode !== 'manage-users');

    renderActiveWorkspace();
  };

  const updateUnreadGlobalBadges = () => {
    if (!state.currentUser) return;
    const myDocs = state.documents.filter(d => isAssignedTo(d, meId()));
    const unreadCount = myDocs.filter(d => !isReadBy(d, meId())).length;

    document.querySelectorAll('[data-badge="my-unread"]').forEach(el => {
      el.textContent = String(unreadCount);
      el.classList.toggle('hidden', unreadCount === 0);
    });

    document.title = unreadCount > 0 ? `(${unreadCount}) ${APP_TITLE}` : APP_TITLE;
  };

  const renderActiveWorkspace = () => {
    if (!state.currentUser) return;
    updateUnreadGlobalBadges();
    updateHeaderProfile();

    if (state.activeMode === 'manage-docs') {
      renderManageDocsWorkspace();
    } else if (state.activeMode === 'manage-users') {
      renderManageUsersWorkspace();
    } else {
      renderPersonalInbox();
    }
  };

  /* ==========================================================================
     11. WORKSPACE 1: PERSONAL INBOX & RECIPIENT DASHBOARD
     ========================================================================== */
  const getPriorityBadgeHtml = (priority) => {
    if (priority === 'ด่วนที่สุด') {
      return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200"><i class="fa-solid fa-bolt text-[11px]" aria-hidden="true"></i>ด่วนที่สุด</span>';
    }
    if (priority === 'ด่วน') {
      return '<span class="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-md text-xs font-semibold bg-amber-50 text-amber-800 border border-amber-200">ด่วน</span>';
    }
    return '<span class="inline-flex items-center px-2.5 py-0.5 rounded-md text-xs font-medium bg-slate-100 text-slate-600">ปกติ</span>';
  };

  const renderPersonalInbox = () => {
    const me = meId();
    const myDocs = state.documents.filter(d => isAssignedTo(d, me));
    const unreadDocs = myDocs.filter(d => !isReadBy(d, me));
    const readDocs = myDocs.filter(d => isReadBy(d, me));
    const urgentOrDueUnread = unreadDocs.filter(d => {
      const days = daysUntil(d.endDate);
      return d.priority !== 'ปกติ' || (days !== null && days <= CONFIG.NEAR_DEADLINE_DAYS);
    });

    const totalCount = myDocs.length;
    const readRate = totalCount > 0 ? Math.round((readDocs.length / totalCount) * 100) : 100;

    const sortValCurrent = $('inbox-sort-select')?.value || 'system';
    const kpiUnreadActive = state.inboxTab === 'unread' && sortValCurrent !== 'deadline';
    const kpiUrgentActive = state.inboxTab === 'unread' && sortValCurrent === 'deadline';
    const kpiReadActive = state.inboxTab === 'read';

    // 1. Personal KPI Dashboard Cards
    $('inbox-kpi-grid').innerHTML = `
      <button type="button" data-inbox-kpi="unread"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${unreadDocs.length ? 'border-rose-200' : 'border-slate-200'} ${kpiUnreadActive ? 'ring-2 ring-rose-500/25 border-rose-300' : ''} p-4 shadow-sm transition cursor-pointer flex items-center justify-between gap-3">
        <div>
          <span class="block text-xs font-semibold text-slate-500">ยังไม่อ่าน (รอรับทราบ)</span>
          <span class="block text-2xl sm:text-3xl font-bold ${unreadDocs.length ? 'text-rose-600' : 'text-slate-900'} mt-0.5">${unreadDocs.length} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        </div>
        <span class="w-11 h-11 rounded-xl ${unreadDocs.length ? 'bg-rose-50 text-rose-600' : 'bg-slate-100 text-slate-500'} flex items-center justify-center text-lg shrink-0">
          <i class="fa-regular fa-envelope" aria-hidden="true"></i>
        </span>
      </button>

      <button type="button" data-inbox-kpi="urgent"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${urgentOrDueUnread.length ? 'border-amber-200' : 'border-slate-200'} ${kpiUrgentActive ? 'ring-2 ring-amber-500/25 border-amber-400' : ''} p-4 shadow-sm transition cursor-pointer flex items-center justify-between gap-3">
        <div>
          <span class="block text-xs font-semibold text-slate-500">ด่วน / ใกล้หรือเกินกำหนด</span>
          <span class="block text-2xl sm:text-3xl font-bold ${urgentOrDueUnread.length ? 'text-amber-600' : 'text-slate-900'} mt-0.5">${urgentOrDueUnread.length} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        </div>
        <span class="w-11 h-11 rounded-xl ${urgentOrDueUnread.length ? 'bg-amber-50 text-amber-600' : 'bg-slate-100 text-slate-500'} flex items-center justify-center text-lg shrink-0">
          <i class="fa-regular fa-clock" aria-hidden="true"></i>
        </span>
      </button>

      <button type="button" data-inbox-kpi="read"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${kpiReadActive ? 'ring-2 ring-emerald-500/25 border-emerald-400' : 'border-slate-200'} p-4 shadow-sm transition cursor-pointer flex items-center justify-between gap-3">
        <div>
          <span class="block text-xs font-semibold text-slate-500">อ่านรับทราบแล้ว (ค้นหาย้อนหลัง)</span>
          <span class="block text-2xl sm:text-3xl font-bold text-emerald-600 mt-0.5">${readDocs.length} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        </div>
        <span class="w-11 h-11 rounded-xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-lg shrink-0">
          <i class="fa-solid fa-check" aria-hidden="true"></i>
        </span>
      </button>

      <div class="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-col justify-between">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-xs font-semibold text-slate-500">ความคืบหน้าการอ่านของฉัน</span>
          <span class="text-lg font-bold text-brand-700">${readRate}%</span>
        </div>
        <div class="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden my-2" role="progressbar" aria-valuemin="0" aria-valuemax="100" aria-valuenow="${readRate}" aria-label="อัตราการอ่านเอกสารของฉัน">
          <div class="h-full rounded-full transition-all duration-300 ${readRate === 100 ? 'bg-emerald-500' : 'bg-brand-600'}" style="width: ${readRate}%"></div>
        </div>
        <div class="text-xs text-slate-500">อ่านแล้ว ${readDocs.length} จากทั้งหมด ${totalCount} เรื่อง</div>
      </div>
    `;

    // 2. Update Tabs
    $('inbox-count-unread').textContent = String(unreadDocs.length);
    $('inbox-count-read').textContent = String(readDocs.length);
    $('inbox-count-all').textContent = String(myDocs.length);

    document.querySelectorAll('[data-inbox-tab]').forEach(tab => {
      const selected = tab.getAttribute('data-inbox-tab') === state.inboxTab;
      tab.setAttribute('aria-selected', String(selected));
    });

    // 3. Filter & Sort
    let list = state.inboxTab === 'unread' ? unreadDocs
      : state.inboxTab === 'read' ? readDocs
        : myDocs;

    const q = ($('inbox-search-input')?.value || '').trim().toLowerCase();
    const typeVal = $('inbox-type-filter')?.value || 'all';
    const prioVal = $('inbox-priority-filter')?.value || 'all';
    const sortVal = $('inbox-sort-select')?.value || 'system';

    if (q) {
      list = list.filter(d =>
        d.title.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.docType.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q)
      );
    }
    if (typeVal !== 'all') list = list.filter(d => d.docType === typeVal);
    if (prioVal !== 'all') list = list.filter(d => d.priority === prioVal);

    list = sortDocumentsList(list, sortVal);

    const hasFilters = Boolean(q || typeVal !== 'all' || prioVal !== 'all' || sortVal !== 'system');
    $('inbox-reset-btn').classList.toggle('hidden', !hasFilters);
    $('inbox-result-summary').textContent = hasFilters ? `พบ ${list.length} เรื่อง` : '';

    const grid = $('inbox-docs-grid');
    const empty = $('inbox-empty-state');

    if (list.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      empty.innerHTML = renderInboxEmptyHtml({ hasFilters, unreadCount: unreadDocs.length, readCount: readDocs.length });
      return;
    }

    empty.classList.add('hidden');
    empty.innerHTML = '';
    grid.innerHTML = list.map(renderPersonalDocCard).join('');
  };

  const renderPersonalDocCard = (doc) => {
    const me = meId();
    const read = isReadBy(doc, me);
    const readAt = read ? getReadTimestamp(doc, me) : '';
    const openedBefore = !read && state.openedDocIds.has(doc.id);
    const isPendingSync = read && getPendingAcks().some(p => p.docId === doc.id && normId(p.userId) === normId(me));
    const vis = computeCardVisualState(doc, 'personal');
    const attCount = doc.attachments.length;

    return `
      <article data-card-open-doc="${escapeHtml(doc.id)}" class="doc-card ${vis.glowClass} p-5 sm:p-6 flex flex-col justify-between gap-4 cursor-pointer">
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600">${escapeHtml(doc.id)}</span>
              <span class="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-100">${escapeHtml(doc.docType)}</span>
              ${getPriorityBadgeHtml(doc.priority)}
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold border ${vis.badgeClass}">
              ${isPendingSync ? 'กำลังซิงค์สถานะ...' : escapeHtml(vis.badgeText)}
            </span>
          </div>

          <h2 class="text-lg sm:text-xl font-bold text-slate-900 hover:text-brand-700 leading-snug break-words transition">${escapeHtml(doc.title)}</h2>

          ${doc.summary ? `
            <p class="text-sm text-slate-700 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2.5 leading-relaxed font-reading whitespace-pre-line">${escapeHtml(doc.summary)}</p>
          ` : ''}

          ${openedBefore ? `
            <div class="inline-flex items-center gap-1.5 text-xs font-semibold text-amber-800 bg-amber-50 border border-amber-200 px-2.5 py-1 rounded-lg">
              <i class="fa-regular fa-eye" aria-hidden="true"></i>
              <span>เปิดดูแล้ว แต่ยังไม่ได้กดยืนยันรับทราบ</span>
            </div>
          ` : ''}
        </div>

        <div class="space-y-3.5 pt-2 border-t border-slate-100">
          <div class="flex flex-wrap items-center justify-between gap-2 text-xs sm:text-sm text-slate-500">
            <div class="flex flex-wrap items-center gap-x-4 gap-y-1">
              <span>เริ่ม: <strong class="text-slate-700 font-medium">${escapeHtml(formatThaiDate(doc.startDate))}</strong></span>
              <span>ครบกำหนด: <strong class="text-slate-700 font-medium">${escapeHtml(formatThaiDate(doc.endDate))}</strong></span>
            </div>
            <span class="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
              <i class="fa-solid fa-paperclip text-slate-400" aria-hidden="true"></i>
              ${attCount} รายการแนบ
            </span>
          </div>

          <div class="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
            ${read ? `
              <div class="text-xs sm:text-sm font-medium text-emerald-800 flex items-center gap-1.5">
                <i class="fa-solid fa-circle-check text-emerald-600" aria-hidden="true"></i>
                <span>รับทราบแล้ว${readAt ? ` • ${escapeHtml(formatThaiDateTime(readAt))}` : ''}</span>
              </div>
              <button type="button" data-open-doc="${escapeHtml(doc.id)}"
                class="px-4 py-2 rounded-xl border border-slate-300 hover:bg-slate-50 text-slate-700 font-semibold text-sm transition inline-flex items-center justify-center gap-2 cursor-pointer">
                <i class="fa-regular fa-file-lines" aria-hidden="true"></i>
                <span>เปิดดูเอกสารอีกครั้ง</span>
              </button>
            ` : `
              <span class="text-xs text-slate-500 hidden sm:inline">คลิกเปิดอ่านเพื่อกดรับทราบ</span>
              <button type="button" data-open-doc="${escapeHtml(doc.id)}"
                class="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-semibold text-sm sm:text-base transition inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm">
                <i class="fa-solid fa-book-open" aria-hidden="true"></i>
                <span>เปิดอ่านและรับทราบ</span>
              </button>
            `}
          </div>
        </div>
      </article>
    `;
  };

  const renderInboxEmptyHtml = ({ hasFilters, unreadCount, readCount }) => {
    if (hasFilters) {
      return `
        <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <div class="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl">
            <i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i>
          </div>
          <h2 class="text-lg font-bold text-slate-900">ไม่พบเอกสารตามคำค้นหา</h2>
          <p class="text-sm text-slate-500">ลองเปลี่ยนคำค้นหาหรือล้างตัวกรองเพื่อดูรายการทั้งหมด</p>
          <button type="button" data-inbox-empty="reset" class="px-4 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-700 text-sm font-semibold cursor-pointer">
            ล้างตัวกรองทั้งหมด
          </button>
        </div>`;
    }
    if (state.inboxTab === 'unread') {
      return `
        <div class="bg-white rounded-2xl border border-emerald-200 p-10 text-center space-y-3">
          <div class="w-14 h-14 mx-auto rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center text-2xl">
            <i class="fa-solid fa-check" aria-hidden="true"></i>
          </div>
          <h2 class="text-xl font-bold text-slate-900">ไม่มีหนังสือเวียนค้างอ่าน</h2>
          <p class="text-sm sm:text-base text-slate-600">ท่านได้เปิดอ่านและกดรับทราบเอกสารครบทุกเรื่องแล้ว</p>
          ${readCount > 0 ? `
            <button type="button" data-inbox-empty="go-read" class="px-5 py-2.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-sm font-semibold cursor-pointer">
              ดูประวัติเอกสารที่อ่านแล้ว (${readCount} เรื่อง)
            </button>
          ` : ''}
        </div>`;
    }
    return `
      <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-2">
        <div class="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl">
          <i class="fa-regular fa-folder-open" aria-hidden="true"></i>
        </div>
        <h2 class="text-lg font-bold text-slate-900">${state.inboxTab === 'read' ? 'ยังไม่มีรายการที่อ่านแล้ว' : 'ยังไม่มีเอกสารเวียนถึงท่าน'}</h2>
        <p class="text-sm text-slate-500">${unreadCount > 0 ? `ท่านมีเอกสารรออ่าน ${unreadCount} เรื่องในแท็บ "ยังไม่อ่าน"` : 'เมื่อมีหนังสือเวียนส่งถึงท่าน รายการจะแสดงในหน้านี้'}</p>
      </div>`;
  };

  /* ==========================================================================
     12. POPUP VIEWER & 1-CLICK ACKNOWLEDGE
     ========================================================================== */
  const toDrivePreviewUrl = (url) => {
    const s = String(url || '').trim();
    const m = s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
    return m ? `https://drive.google.com/file/d/${m[1]}/preview` : '';
  };

  const setViewerLoading = (loading) => {
    const loader = $('viewer-loading');
    clearTimeout(state.viewerLoadTimer);
    state.viewerLoadTimer = null;
    if (!loader) return;
    loader.classList.toggle('hidden', !loading);
    loader.classList.toggle('flex', loading);
    if (loading) {
      const token = ++state.viewerLoadToken;
      state.viewerLoadTimer = setTimeout(() => {
        if (state.viewerLoadToken === token) setViewerLoading(false);
      }, 6500);
    }
  };

  const cleanupViewerMedia = () => {
    setViewerLoading(false);
    const iframe = $('viewer-iframe');
    const img = $('viewer-image');
    if (iframe) iframe.src = 'about:blank';
    if (img) img.removeAttribute('src');
    state.activeBlobUrls.forEach(u => URL.revokeObjectURL(u));
    state.activeBlobUrls = [];
    state.viewingDocId = null;
    state.viewingAttachmentIndex = 0;
  };

  const openViewerDialog = (docId, attIndex = 0) => {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc) return;

    cleanupViewerMedia();
    state.viewingDocId = docId;
    markDocOpened(docId);

    $('viewer-badges').innerHTML = `
      <span class="px-2 py-0.5 rounded bg-slate-100 text-slate-600 font-semibold">${escapeHtml(doc.id)}</span>
      <span class="px-2 py-0.5 rounded bg-brand-50 text-brand-700 font-semibold">${escapeHtml(doc.docType)}</span>
      ${getPriorityBadgeHtml(doc.priority)}
    `;
    $('viewer-title').textContent = doc.title;

    const sumBox = $('viewer-summary-box');
    if (doc.summary) {
      sumBox.textContent = `หมายเหตุ: ${doc.summary}`;
      sumBox.classList.remove('hidden');
    } else {
      sumBox.classList.add('hidden');
    }

    renderViewerAttachmentTabs(doc, attIndex);
    renderViewerAttachmentContent(doc, attIndex);
    renderViewerFooter(doc);

    openDialog('dialog-viewer');
    // อัปเดตป้าย "เปิดดูแล้ว" เบื้องหลัง
    if (state.activeMode === 'inbox') renderPersonalInbox();
  };

  const renderViewerAttachmentTabs = (doc, activeIdx) => {
    const bar = $('viewer-attachments-bar');
    const list = doc.attachments || [];
    if (list.length <= 1) {
      bar.classList.add('hidden');
      bar.innerHTML = '';
      return;
    }

    bar.classList.remove('hidden');
    bar.innerHTML = list.map((att, idx) => {
      const active = idx === activeIdx;
      const icon = att.kind === 'link' && !toDrivePreviewUrl(att.url) ? 'fa-link' : 'fa-file-lines';
      return `
        <button type="button" data-viewer-att="${idx}"
          class="px-3 py-1.5 rounded-lg text-xs sm:text-sm font-semibold whitespace-nowrap inline-flex items-center gap-1.5 transition cursor-pointer min-h-[34px] ${active ? 'bg-brand-600 text-white shadow-sm' : 'bg-white text-slate-700 border border-slate-200 hover:bg-slate-100'}">
          <i class="fa-solid ${icon}" aria-hidden="true"></i>
          <span>${idx + 1}. ${escapeHtml(att.name)}</span>
        </button>
      `;
    }).join('');
  };

  const renderViewerAttachmentContent = (doc, idx) => {
    state.viewingAttachmentIndex = idx;
    const att = (doc.attachments || [])[idx];
    const iframe = $('viewer-iframe');
    const img = $('viewer-image');
    const linkCard = $('viewer-link-card');
    const extBtn = $('viewer-external-link');

    setViewerLoading(false);
    iframe.classList.add('hidden');
    img.classList.add('hidden');
    linkCard.classList.add('hidden');
    iframe.src = 'about:blank';

    if (!att || !att.url) {
      $('viewer-link-card-title').textContent = 'ไม่พบไฟล์แนบในรายการนี้';
      $('viewer-link-card-url').textContent = '';
      $('viewer-link-card-btn').classList.add('hidden');
      extBtn.classList.add('hidden');
      linkCard.classList.remove('hidden');
      return;
    }

    $('viewer-link-card-btn').classList.remove('hidden');
    extBtn.classList.remove('hidden');
    extBtn.href = att.url;

    const drivePreview = toDrivePreviewUrl(att.url);
    const isDirectImage = !drivePreview && (/^image\//i.test(att.mimeType || '') || /\.(png|jpe?g|webp|gif)(\?|$)/i.test(att.url));
    const isDirectPdf = !drivePreview && (/application\/pdf/i.test(att.mimeType || '') || /\.pdf(\?|$)/i.test(att.url));

    if (drivePreview) {
      setViewerLoading(true);
      iframe.src = drivePreview;
      iframe.classList.remove('hidden');
    } else if (isDirectImage) {
      setViewerLoading(true);
      img.src = att.url;
      img.classList.remove('hidden');
    } else if (isDirectPdf) {
      setViewerLoading(true);
      iframe.src = att.url;
      iframe.classList.remove('hidden');
    } else {
      $('viewer-link-card-title').textContent = att.name || 'ลิงก์เอกสารภายนอก';
      $('viewer-link-card-url').textContent = att.url;
      $('viewer-link-card-btn').href = att.url;
      linkCard.classList.remove('hidden');
    }
  };

  const renderViewerFooter = (doc) => {
    const me = meId();
    const assigned = isAssignedTo(doc, me);
    const alreadyRead = isReadBy(doc, me);
    const readAt = alreadyRead ? getReadTimestamp(doc, me) : '';

    $('viewer-status-meta').textContent = `เริ่มเวียน ${formatThaiDate(doc.startDate)} • ครบกำหนด ${formatThaiDate(doc.endDate)}`;

    const slot = $('viewer-action-slot');
    if (alreadyRead) {
      slot.innerHTML = `
        <div class="px-4 py-2 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-sm font-semibold inline-flex items-center gap-2">
          <i class="fa-solid fa-circle-check text-emerald-600" aria-hidden="true"></i>
          <span>อ่านและรับทราบแล้ว${readAt ? ` (${escapeHtml(formatThaiDateTime(readAt))})` : ''}</span>
        </div>
      `;
    } else if (assigned) {
      // 1-Click Read Confirmation (No redundant checkbox step per user preference A3)
      slot.innerHTML = `
        <button type="button" id="viewer-ack-btn"
          class="w-full sm:w-auto px-6 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-700 active:bg-emerald-800 text-white font-semibold text-base transition inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm">
          <i class="fa-solid fa-check" aria-hidden="true"></i>
          <span>อ่านและรับทราบแล้ว</span>
        </button>
      `;
    } else {
      slot.innerHTML = `
        <span class="px-3.5 py-2 rounded-xl bg-slate-100 text-slate-600 text-xs sm:text-sm font-medium">
          เอกสารนี้ไม่ได้ระบุส่งถึงท่านโดยตรง
        </span>
      `;
    }
  };

  const acknowledgeCurrentDoc = async (docId) => {
    const doc = state.documents.find(d => d.id === docId);
    const me = meId();
    if (!doc || !me || isReadBy(doc, me)) return;

    const stamp = nowStamp();
    doc.acknowledgedUsers.push(me);
    doc.acknowledgedDetails[me] = stamp;

    queuePendingAck(docId, me, stamp);
    saveCache();
    closeDialog('dialog-viewer');
    renderActiveWorkspace();

    try {
      updateSyncUi('syncing');
      const res = await apiPost('acknowledge', { docId, userId: me, ackAt: stamp });
      if (res && res.status === 'success') {
        clearPendingAck(docId, me);
        if (Array.isArray(res.acknowledgedUsers)) doc.acknowledgedUsers = parseIdList(res.acknowledgedUsers);
        if (res.acknowledgedDetails) Object.assign(doc.acknowledgedDetails, res.acknowledgedDetails);
        saveCache();
        updateSyncUi('ok');
        showToast(`บันทึกสถานะ "อ่านแล้ว" เรื่อง "${doc.title}" เรียบร้อย`, 'success');
      } else {
        throw new Error((res && res.message) || 'บันทึกไม่สำเร็จ');
      }
    } catch {
      updateSyncUi('ok');
      showToast('บันทึกสถานะไว้ในเครื่องแล้ว ระบบจะซิงค์ขึ้น Google Sheets อัตโนมัติ', 'info');
    }
    renderActiveWorkspace();
  };

  /* ==========================================================================
     13. WORKSPACE 2: DOCUMENT MANAGEMENT & TRACKING (ADMIN + SUPER ADMIN)
     ========================================================================== */
  const renderManageDocsWorkspace = () => {
    if (!canManageDocs()) return;

    const docs = state.documents;
    let totalAssign = 0;
    let totalRead = 0;
    let incompleteDocs = 0;
    let overdueDocs = 0;

    docs.forEach(d => {
      const s = getDocStats(d);
      totalAssign += s.total;
      totalRead += s.readCount;
      if (!s.isComplete) {
        incompleteDocs += 1;
        const days = daysUntil(d.endDate);
        if (days !== null && days < 0) overdueDocs += 1;
      }
    });

    const overallRate = totalAssign > 0 ? Math.round((totalRead / totalAssign) * 100) : 0;
    const completeDocs = docs.length - incompleteDocs;

    const sortSel = $('admin-sort-default-select');
    if (sortSel) sortSel.value = state.systemSortOrder || 'date-desc';

    const activeStateVal = $('manage-doc-state-filter')?.value || 'all';
    const isDocsTab = state.manageSubTab === 'docs';

    $('manage-kpi-grid').innerHTML = `
      <button type="button" data-manage-kpi="all"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${isDocsTab && activeStateVal === 'all' ? 'ring-2 ring-brand-500/25 border-brand-300' : 'border-slate-200'} p-4 shadow-sm transition cursor-pointer">
        <span class="block text-xs font-semibold text-slate-500">หนังสือเวียนทั้งหมด</span>
        <span class="block text-2xl sm:text-3xl font-bold text-slate-900 mt-0.5">${docs.length} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        <span class="block text-xs text-slate-500 mt-1">อ่านครบทุกท่านแล้ว ${completeDocs} เรื่อง</span>
      </button>

      <button type="button" data-manage-kpi="staff"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${!isDocsTab ? 'ring-2 ring-brand-500/25 border-brand-300' : 'border-slate-200'} p-4 shadow-sm transition cursor-pointer">
        <div class="flex items-baseline justify-between gap-2">
          <span class="text-xs font-semibold text-slate-500">อัตราการอ่านรวมทั้งหน่วยงาน</span>
          <span class="text-lg font-bold text-brand-700">${overallRate}%</span>
        </div>
        <div class="w-full bg-slate-100 rounded-full h-2.5 overflow-hidden my-2">
          <div class="h-full bg-brand-600 rounded-full transition-all duration-300" style="width: ${overallRate}%"></div>
        </div>
        <span class="block text-xs text-slate-500">รับทราบแล้ว ${totalRead}/${totalAssign} • ดูรายบุคคล</span>
      </button>

      <button type="button" data-manage-kpi="incomplete"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${incompleteDocs ? 'border-amber-200' : 'border-slate-200'} ${isDocsTab && activeStateVal === 'incomplete' ? 'ring-2 ring-amber-500/25 border-amber-400' : ''} p-4 shadow-sm transition cursor-pointer">
        <span class="block text-xs font-semibold text-slate-500">เรื่องที่ยังมีผู้ไม่อ่าน</span>
        <span class="block text-2xl sm:text-3xl font-bold ${incompleteDocs ? 'text-amber-600' : 'text-emerald-600'} mt-0.5">${incompleteDocs} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        <span class="block text-xs text-slate-500 mt-1">${incompleteDocs ? 'คลิกเพื่อกรองรายการค้างอ่าน' : 'ครบถ้วนสมบูรณ์ทุกรายการ'}</span>
      </button>

      <button type="button" data-manage-kpi="overdue"
        class="text-left bg-white hover:bg-slate-50 rounded-2xl border ${overdueDocs ? 'border-rose-200' : 'border-slate-200'} ${isDocsTab && activeStateVal === 'overdue' ? 'ring-2 ring-rose-500/25 border-rose-400' : ''} p-4 shadow-sm transition cursor-pointer">
        <span class="block text-xs font-semibold text-slate-500">เกินกำหนดและยังอ่านไม่ครบ</span>
        <span class="block text-2xl sm:text-3xl font-bold ${overdueDocs ? 'text-rose-600' : 'text-slate-900'} mt-0.5">${overdueDocs} <span class="text-sm font-normal text-slate-500">เรื่อง</span></span>
        <span class="block text-xs text-slate-500 mt-1">${overdueDocs ? 'คลิกเพื่อกรองรายการเกินกำหนด' : `บุคลากรทั้งหมด ${state.users.length} คน`}</span>
      </button>
    `;

    $('manage-count-docs').textContent = String(docs.length);
    $('manage-count-staff').textContent = String(state.users.length);

    $('manage-subtab-docs').setAttribute('aria-selected', String(isDocsTab));
    $('manage-subtab-staff').setAttribute('aria-selected', String(!isDocsTab));
    $('manage-panel-docs').hidden = !isDocsTab;
    $('manage-panel-staff').hidden = isDocsTab;
    $('manage-docs-grid-wrap').classList.toggle('hidden', !isDocsTab);

    if (isDocsTab) {
      renderAdminDocsList();
    } else {
      renderStaffTrackingTable();
    }
  };

  const renderAdminDocsList = () => {
    let list = state.documents.slice();
    const q = ($('manage-doc-search')?.value || '').trim().toLowerCase();
    const typeVal = $('manage-doc-type-filter')?.value || 'all';
    const targetVal = $('manage-doc-target-filter')?.value || 'all';
    const stateVal = $('manage-doc-state-filter')?.value || 'all';

    if (q) {
      list = list.filter(d =>
        d.title.toLowerCase().includes(q) ||
        d.id.toLowerCase().includes(q) ||
        d.summary.toLowerCase().includes(q) ||
        d.createdBy.toLowerCase().includes(q)
      );
    }
    if (typeVal !== 'all') list = list.filter(d => d.docType === typeVal);
    if (targetVal === 'everyone') list = list.filter(d => d.targetType === 'all');
    if (targetVal === 'specific') list = list.filter(d => d.targetType === 'specific');

    if (stateVal !== 'all') {
      list = list.filter(d => {
        const vis = computeCardVisualState(d, 'admin');
        if (stateVal === 'incomplete') return !vis.stats.isComplete;
        if (stateVal === 'complete') return vis.stats.isComplete;
        return vis.stateKey === stateVal;
      });
    }

    list = sortDocumentsList(list, 'system');

    const hasFilter = Boolean(q || typeVal !== 'all' || targetVal !== 'all' || stateVal !== 'all');
    $('manage-doc-reset-btn').classList.toggle('hidden', !hasFilter);

    const grid = $('manage-docs-grid');
    const empty = $('manage-docs-empty');

    if (list.length === 0) {
      grid.innerHTML = '';
      empty.classList.remove('hidden');
      empty.innerHTML = `
        <div class="bg-white rounded-2xl border border-slate-200 p-10 text-center space-y-3">
          <div class="w-12 h-12 mx-auto rounded-xl bg-slate-100 text-slate-400 flex items-center justify-center text-xl">
            <i class="fa-regular fa-folder-open" aria-hidden="true"></i>
          </div>
          <h2 class="text-lg font-bold text-slate-900">${hasFilter ? 'ไม่พบหนังสือเวียนตามตัวกรอง' : 'ยังไม่มีหนังสือเวียนในระบบ'}</h2>
          <p class="text-sm text-slate-500">${hasFilter ? 'ลองล้างตัวกรองเพื่อดูเอกสารทั้งหมด' : 'คลิกปุ่ม "ส่งหนังสือเวียนใหม่" ด้านบนเพื่อเริ่มต้นเวียนเอกสารฉบับแรก'}</p>
        </div>
      `;
      return;
    }

    empty.classList.add('hidden');
    empty.innerHTML = '';
    grid.innerHTML = list.map(renderAdminDocCard).join('');
  };

  const renderAdminDocCard = (doc) => {
    const vis = computeCardVisualState(doc, 'admin');
    const stats = vis.stats;
    const scopeText = doc.targetType === 'all'
      ? `ส่งทุกคน (${stats.total} คน)`
      : `ส่งเฉพาะบุคคล (${stats.total} คน)`;
    const senderName = formatCreatedBy(doc.createdBy);

    return `
      <article class="doc-card ${vis.glowClass} p-5 sm:p-6 flex flex-col justify-between gap-4">
        <div class="space-y-3">
          <div class="flex items-center justify-between gap-2 flex-wrap">
            <div class="flex items-center gap-1.5 flex-wrap">
              <span class="px-2 py-0.5 rounded-md text-xs font-semibold bg-slate-100 text-slate-600">${escapeHtml(doc.id)}</span>
              <span class="px-2.5 py-0.5 rounded-md text-xs font-semibold bg-brand-50 text-brand-700 border border-brand-100">${escapeHtml(doc.docType)}</span>
              ${getPriorityBadgeHtml(doc.priority)}
            </div>
            <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold border ${vis.badgeClass}">${escapeHtml(vis.badgeText)}</span>
          </div>

          <h2 data-admin-doc="view" data-id="${escapeHtml(doc.id)}"
            class="text-lg sm:text-xl font-bold text-slate-900 hover:text-brand-700 leading-snug break-words transition cursor-pointer">${escapeHtml(doc.title)}</h2>

          ${doc.summary ? `
            <p class="text-sm text-slate-600 bg-slate-50 border border-slate-200/80 rounded-xl px-3.5 py-2 leading-relaxed font-reading line-clamp-2">${escapeHtml(doc.summary)}</p>
          ` : ''}

          <div class="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs sm:text-sm text-slate-500">
            <span>ผู้รับ: <strong class="text-slate-700 font-medium">${escapeHtml(scopeText)}</strong></span>
            <span>เริ่ม: <strong class="text-slate-700 font-medium">${escapeHtml(formatThaiDate(doc.startDate))}</strong></span>
            <span>ครบกำหนด: <strong class="text-slate-700 font-medium">${escapeHtml(formatThaiDate(doc.endDate))}</strong></span>
            <span>แนบ: <strong class="text-slate-700 font-medium">${doc.attachments.length} รายการ</strong></span>
            ${senderName ? `<span>ผู้ส่ง: <strong class="text-slate-700 font-medium">${escapeHtml(senderName)}</strong></span>` : ''}
          </div>

          <!-- Per-Document Read Progress Bar -->
          <div class="p-3.5 rounded-xl bg-slate-50 border border-slate-200/90 space-y-2">
            <div class="flex items-center justify-between text-xs sm:text-sm">
              <span class="font-semibold text-slate-700">อ่านแล้ว ${stats.readCount} / ${stats.total} คน (${stats.percent}%)</span>
              <span class="${stats.unreadCount ? 'text-rose-600 font-semibold' : 'text-emerald-600 font-semibold'}">
                ${stats.unreadCount ? `ยังไม่อ่าน ${stats.unreadCount} คน` : 'ครบทุกคนแล้ว'}
              </span>
            </div>
            <div class="w-full bg-slate-200 rounded-full h-2 overflow-hidden">
              <div class="h-full rounded-full transition-all duration-300 ${stats.isComplete ? 'bg-emerald-500' : 'bg-brand-600'}" style="width: ${stats.percent}%"></div>
            </div>
          </div>
        </div>

        <div class="pt-3 border-t border-slate-100 flex flex-wrap items-center justify-between gap-2">
          <button type="button" data-admin-doc="track" data-id="${escapeHtml(doc.id)}"
            class="w-full sm:w-auto justify-center px-3.5 py-2 rounded-xl bg-brand-50 hover:bg-brand-100 text-brand-800 border border-brand-200 text-sm font-semibold inline-flex items-center gap-1.5 transition cursor-pointer">
            <i class="fa-solid fa-users" aria-hidden="true"></i>
            <span>ดูรายชื่อคนอ่าน / ยังไม่อ่าน</span>
          </button>

          <div class="flex items-center justify-end gap-1.5 w-full sm:w-auto">
            <button type="button" data-admin-doc="view" data-id="${escapeHtml(doc.id)}"
              class="flex-1 sm:flex-none inline-flex items-center justify-center px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer" title="เปิดดูไฟล์เอกสาร">
              <i class="fa-regular fa-eye mr-1" aria-hidden="true"></i>ดูไฟล์
            </button>
            <button type="button" data-admin-doc="edit" data-id="${escapeHtml(doc.id)}"
              class="flex-1 sm:flex-none inline-flex items-center justify-center px-3 py-2 rounded-xl border border-slate-200 hover:bg-slate-50 text-slate-700 text-sm font-medium cursor-pointer" title="แก้ไขรายละเอียดหรือผู้รับ">
              <i class="fa-regular fa-pen-to-square mr-1" aria-hidden="true"></i>แก้ไข
            </button>
            <button type="button" data-admin-doc="delete" data-id="${escapeHtml(doc.id)}"
              class="px-3 py-2 rounded-xl border border-rose-200 hover:bg-rose-50 text-rose-600 text-sm font-medium cursor-pointer shrink-0" title="ลบหนังสือเวียน" aria-label="ลบหนังสือเวียน">
              <i class="fa-regular fa-trash-can" aria-hidden="true"></i>
            </button>
          </div>
        </div>
      </article>
    `;
  };

  /* --- Sub-view B: Per-Person Reading Progress Table --- */
  const getPersonReadingSummary = (userId) => {
    const assigned = state.documents.filter(d => isAssignedTo(d, userId));
    const read = assigned.filter(d => isReadBy(d, userId));
    const unread = assigned.filter(d => !isReadBy(d, userId));
    const overdue = unread.filter(d => {
      const days = daysUntil(d.endDate);
      return days !== null && days < 0;
    });
    const total = assigned.length;
    const rate = total > 0 ? Math.round((read.length / total) * 100) : 100;
    return { assigned, read, unread, overdue, total, rate };
  };

  const populateDepartmentSelect = (selectId, firstLabel) => {
    const sel = $(selectId);
    if (!sel) return;
    const prev = sel.value;
    const depts = Array.from(new Set(state.users.map(u => u.department || 'ไม่ระบุ'))).sort((a, b) => a.localeCompare(b, 'th'));
    sel.innerHTML = `<option value="all">${escapeHtml(firstLabel)}</option>` +
      depts.map(d => `<option value="${escapeHtml(d)}">${escapeHtml(d)}</option>`).join('');
    if (depts.includes(prev)) sel.value = prev;
  };

  const renderStaffTrackingTable = () => {
    populateDepartmentSelect('staff-track-dept-filter', 'ทุกกลุ่มงาน / ตำแหน่ง');

    const q = ($('staff-track-search')?.value || '').trim().toLowerCase();
    const deptVal = $('staff-track-dept-filter')?.value || 'all';
    const statusVal = $('staff-track-status-filter')?.value || 'all';
    const sortVal = $('staff-track-sort')?.value || 'unread-desc';

    let rows = state.users.map(u => ({
      user: u,
      summary: getPersonReadingSummary(u.id)
    }));

    if (q) {
      rows = rows.filter(({ user }) =>
        user.name.toLowerCase().includes(q) ||
        user.id.toLowerCase().includes(q) ||
        user.department.toLowerCase().includes(q)
      );
    }
    if (deptVal !== 'all') {
      rows = rows.filter(({ user }) => user.department === deptVal);
    }
    if (statusVal === 'has-unread') {
      rows = rows.filter(({ summary }) => summary.unread.length > 0);
    } else if (statusVal === 'has-overdue') {
      rows = rows.filter(({ summary }) => summary.overdue.length > 0);
    } else if (statusVal === 'all-read') {
      rows = rows.filter(({ summary }) => summary.unread.length === 0);
    }

    rows.sort((a, b) => {
      if (sortVal === 'rate-asc') {
        return a.summary.rate - b.summary.rate || b.summary.unread.length - a.summary.unread.length;
      }
      if (sortVal === 'name-asc') {
        return a.user.name.localeCompare(b.user.name, 'th');
      }
      return b.summary.unread.length - a.summary.unread.length || a.user.name.localeCompare(b.user.name, 'th');
    });

    const tbody = $('staff-track-tbody');
    if (rows.length === 0) {
      tbody.innerHTML = `<tr><td colspan="7" class="text-center py-10 text-slate-500 text-sm">ไม่พบรายชื่อบุคลากรตามเงื่อนไขที่เลือก</td></tr>`;
      return;
    }

    tbody.innerHTML = rows.map(({ user, summary }) => `
      <tr>
        <th scope="row" class="font-semibold text-slate-900">
          <div>${escapeHtml(user.name)}</div>
          <div class="text-xs font-normal text-slate-500">รหัส ${escapeHtml(user.id)}</div>
        </th>
        <td data-label="กลุ่มงาน" class="text-sm text-slate-600">${escapeHtml(user.department)}</td>
        <td data-label="ได้รับมอบหมาย" class="text-center font-medium text-slate-700">${summary.total}</td>
        <td data-label="อ่านแล้ว" class="text-center font-semibold text-emerald-700">${summary.read.length}</td>
        <td data-label="ยังไม่อ่าน" class="text-center">
          ${summary.unread.length === 0
            ? '<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">ครบแล้ว</span>'
            : `<span class="px-2.5 py-0.5 rounded-full text-xs font-semibold ${summary.overdue.length ? 'bg-rose-50 text-rose-700 border border-rose-200' : 'bg-amber-50 text-amber-800 border border-amber-200'}">${summary.unread.length} เรื่อง${summary.overdue.length ? ` (เกินกำหนด ${summary.overdue.length})` : ''}</span>`
          }
        </td>
        <td data-label="อัตราการอ่าน">
          <div class="flex items-center gap-2 min-w-[120px]">
            <div class="flex-1 bg-slate-100 rounded-full h-2 overflow-hidden">
              <div class="h-full rounded-full ${summary.rate === 100 ? 'bg-emerald-500' : 'bg-brand-600'}" style="width: ${summary.rate}%"></div>
            </div>
            <span class="text-xs font-semibold text-slate-700 w-9 text-right">${summary.rate}%</span>
          </div>
        </td>
        <td data-label="ตรวจสอบ" class="text-right">
          <button type="button" data-open-person-track="${escapeHtml(user.id)}"
            class="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs sm:text-sm font-semibold text-slate-700 cursor-pointer min-h-0">
            ดูรายละเอียด
          </button>
        </td>
      </tr>
    `).join('');
  };

  /* ==========================================================================
     14. CREATE & EDIT DOCUMENT MODAL (Multi-File + External Links + Anti-Duplicate)
     ========================================================================== */
  const openDocEditorModal = (mode = 'create', docId = '') => {
    if (!canManageDocs()) return;
    const form = $('doc-editor-form');
    if (form) form.reset();

    state.editingDocId = mode === 'edit' ? docId : '';
    const existing = mode === 'edit' ? state.documents.find(d => d.id === docId) : null;

    $('doc-form-id').value = existing ? existing.id : '';
    $('doc-form-heading').textContent = existing ? `แก้ไขหนังสือเวียน (${existing.id})` : 'ส่งหนังสือเวียนใหม่';
    $('doc-form-subheading').textContent = existing
      ? 'แก้ไขข้อมูล ไฟล์แนบ หรือผู้รับ โดยประวัติผู้ที่กดรับทราบไปแล้วจะไม่สูญหาย'
      : 'อัปโหลดไฟล์หรือวางลิงก์เอกสาร และเลือกผู้รับในหน่วยงาน';
    $('doc-save-submit-text').textContent = existing ? 'บันทึกการแก้ไข' : 'บันทึกและส่งหนังสือเวียน';

    $('ext-link-name').value = '';
    $('ext-link-url').value = '';
    $('recipient-search-input').value = '';

    const today = new Date();
    if (existing) {
      $('doc-form-title').value = existing.title;
      $('doc-form-type').value = existing.docType;
      $('doc-form-summary').value = existing.summary || '';
      $('doc-form-start-date').value = existing.startDate || toYMD(today);
      $('doc-form-end-date').value = existing.endDate || '';

      document.querySelectorAll('input[name="docPriority"]').forEach(r => {
        r.checked = r.value === existing.priority;
      });

      state.draftAttachments = existing.attachments.map(a => ({ ...a }));

      const isSpec = existing.targetType === 'specific';
      document.querySelectorAll('input[name="docTargetType"]').forEach(r => {
        r.checked = r.value === (isSpec ? 'specific' : 'all');
      });
      state.selectedRecipientIds = new Set(
        isSpec ? existing.targetUsers : state.users.map(u => u.id)
      );
      $('specific-recipients-panel').classList.toggle('hidden', !isSpec);
    } else {
      $('doc-form-type').value = 'หนังสือเวียน';
      $('doc-form-start-date').value = toYMD(today);
      const nextWeek = new Date(today);
      nextWeek.setDate(today.getDate() + 7);
      $('doc-form-end-date').value = toYMD(nextWeek);

      document.querySelectorAll('input[name="docPriority"]').forEach(r => { r.checked = r.value === 'ปกติ'; });
      document.querySelectorAll('input[name="docTargetType"]').forEach(r => { r.checked = r.value === 'all'; });
      $('specific-recipients-panel').classList.add('hidden');

      state.draftAttachments = [];
      state.selectedRecipientIds = new Set(state.users.map(u => u.id));
    }

    $('target-all-count-hint').textContent = `(${state.users.length} คน)`;
    state.dateFieldErrors = { start: '', end: '' };
    $('doc-form-start-date-display').setCustomValidity('');
    $('doc-form-end-date-display').setCustomValidity('');
    $('doc-form-start-date-display').value = formatDDMMYYYY($('doc-form-start-date').value);
    $('doc-form-end-date-display').value = formatDDMMYYYY($('doc-form-end-date').value);
    updateDocFormDateHints();
    renderDraftAttachments();
    renderRecipientSelector();
    setDocSaveBusy(false);

    openDialog('dialog-doc-form');
    state.docFormInitialSnapshot = serializeDocFormSnapshot();
  };

  const syncDateFieldFromDisplay = (displayId, nativeId, { required = false, fieldKey = 'start' } = {}) => {
    const disp = $(displayId);
    const nat = $(nativeId);
    if (!disp || !nat) return true;
    const raw = disp.value.trim();
    if (!raw) {
      nat.value = '';
      if (required) {
        const msg = 'กรุณาระบุวันที่เริ่มเวียน (วว/ดด/ปปปป)';
        disp.setCustomValidity(msg);
        state.dateFieldErrors[fieldKey] = msg;
        updateDocFormDateHints();
        return false;
      }
      disp.setCustomValidity('');
      state.dateFieldErrors[fieldKey] = '';
      updateDocFormDateHints();
      return true;
    }
    const parsed = parseDDMMYYYY(raw);
    if (!parsed) {
      const msg = 'รูปแบบไม่ถูกต้อง กรุณากรอก วัน/เดือน/ปี เช่น 18/12/2569';
      disp.setCustomValidity(msg);
      state.dateFieldErrors[fieldKey] = msg;
      updateDocFormDateHints();
      return false;
    }
    disp.setCustomValidity('');
    state.dateFieldErrors[fieldKey] = '';
    nat.value = parsed;
    disp.value = formatDDMMYYYY(parsed);
    updateDocFormDateHints();
    return true;
  };

  const handleDateDisplayInput = (e, displayId, nativeId, fieldKey) => {
    const disp = $(displayId);
    const nat = $(nativeId);
    if (!disp || !nat) return;

    disp.setCustomValidity('');
    state.dateFieldErrors[fieldKey] = '';

    const isDelete = e && typeof e.inputType === 'string' && e.inputType.startsWith('delete');
    const atEnd = disp.selectionStart === disp.value.length && disp.selectionEnd === disp.value.length;
    if (!isDelete && atEnd) {
      const raw = disp.value;
      if (/^\d+$/.test(raw)) {
        if (raw.length >= 5) {
          disp.value = `${raw.slice(0, 2)}/${raw.slice(2, 4)}/${raw.slice(4, 8)}`;
        } else if (raw.length >= 3) {
          disp.value = `${raw.slice(0, 2)}/${raw.slice(2)}`;
        }
      } else {
        const m = raw.match(/^(\d{1,2})\/(\d{2})(\d{1,4})$/);
        if (m) {
          disp.value = `${m[1]}/${m[2]}/${m[3].slice(0, 4)}`;
        }
      }
    }

    const trimmed = disp.value.trim();
    if (!trimmed) {
      if (fieldKey === 'end') nat.value = '';
      updateDocFormDateHints();
      return;
    }

    if (/^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{4}$/.test(trimmed)) {
      const parsed = parseDDMMYYYY(trimmed);
      if (parsed) {
        nat.value = parsed;
      } else {
        state.dateFieldErrors[fieldKey] = 'วันที่ไม่มีอยู่จริง กรุณาตรวจสอบ วัน/เดือน/ปี';
      }
    }
    updateDocFormDateHints();
  };

  const openNativeDatePicker = (nativeId) => {
    const el = $(nativeId);
    if (!el) return;
    try {
      if (typeof el.showPicker === 'function') {
        el.showPicker();
        return;
      }
    } catch { /* fallback below */ }
    el.focus();
    el.click();
  };

  const computePresetDueDate = (presetKey) => {
    const sVal = $('doc-form-start-date')?.value || toYMD(new Date());
    const base = ymdToDate(sVal) || new Date();
    if (presetKey === 'eom') {
      return toYMD(new Date(base.getFullYear(), base.getMonth() + 1, 0));
    }
    const days = Number(presetKey);
    if (!Number.isFinite(days)) return '';
    const target = new Date(base.getFullYear(), base.getMonth(), base.getDate() + days);
    return toYMD(target);
  };

  const syncDueDatePresetsUi = () => {
    const curEnd = $('doc-form-end-date')?.value || '';
    document.querySelectorAll('[data-due-preset]').forEach(btn => {
      const key = btn.getAttribute('data-due-preset');
      const match = Boolean(curEnd && curEnd === computePresetDueDate(key));
      btn.classList.toggle('is-active', match);
      btn.setAttribute('aria-pressed', String(match));
    });
  };

  const applyDueDatePreset = (presetKey) => {
    const ymd = computePresetDueDate(presetKey);
    if (!ymd) return;
    $('doc-form-end-date').value = ymd;
    $('doc-form-end-date-display').value = formatDDMMYYYY(ymd);
    $('doc-form-end-date-display').setCustomValidity('');
    state.dateFieldErrors.end = '';
    updateDocFormDateHints();
  };

  const syncEndDateClearBtn = () => {
    const endDisp = $('doc-form-end-date-display');
    const clearBtn = $('clear-end-date-btn');
    if (!endDisp || !clearBtn) return;
    const hasVal = Boolean(endDisp.value.trim() || ($('doc-form-end-date') && $('doc-form-end-date').value));
    clearBtn.classList.toggle('hidden', !hasVal);
    clearBtn.classList.toggle('inline-flex', hasVal);
    endDisp.classList.toggle('pr-[4.5rem]', hasVal);
    endDisp.classList.toggle('pr-10', !hasVal);
  };

  const updateDocFormDateHints = () => {
    const sDisp = $('doc-form-start-date-display');
    const eDisp = $('doc-form-end-date-display');
    const sVal = $('doc-form-start-date').value;
    const eVal = $('doc-form-end-date').value;
    const sHint = $('doc-start-thai');
    const eHint = $('doc-end-thai');

    if (sHint) {
      if (state.dateFieldErrors.start) {
        sHint.textContent = state.dateFieldErrors.start;
        sHint.className = 'text-xs text-rose-600 font-medium mt-1.5 leading-4';
        if (sDisp) sDisp.classList.add('input-invalid');
      } else {
        sHint.textContent = sVal ? formatThaiDate(sVal) : '-';
        sHint.className = 'text-xs text-slate-500 mt-1.5 leading-4';
        if (sDisp) sDisp.classList.remove('input-invalid');
      }
    }

    const rangeErr = (!state.dateFieldErrors.end && sVal && eVal && eVal < sVal)
      ? 'วันครบกำหนดต้องไม่ก่อนวันที่เริ่มเวียน'
      : '';
    const endErr = state.dateFieldErrors.end || rangeErr;

    if (eHint) {
      if (endErr) {
        eHint.textContent = endErr;
        eHint.className = 'text-xs text-rose-600 font-medium mt-1.5 leading-4';
        if (eDisp) eDisp.classList.add('input-invalid');
      } else if (eVal) {
        const d = daysUntil(eVal);
        eHint.textContent = `${formatThaiDate(eVal)}${d !== null && d >= 0 ? ` (อีก ${d} วัน)` : ''}`;
        eHint.className = 'text-xs text-slate-500 mt-1.5 leading-4';
        if (eDisp) eDisp.classList.remove('input-invalid');
      } else {
        eHint.textContent = 'ไม่กำหนดวันสิ้นสุด (แจ้งเพื่อทราบทั่วไป)';
        eHint.className = 'text-xs text-slate-500 mt-1.5 leading-4';
        if (eDisp) eDisp.classList.remove('input-invalid');
      }
    }

    $('doc-form-end-date').min = sVal || '';
    syncEndDateClearBtn();
    syncDueDatePresetsUi();
  };

  const addFilesToDraft = (fileList) => {
    const files = Array.from(fileList || []);
    files.forEach(file => {
      const validType = file.type === 'application/pdf' || /^image\//i.test(file.type) || /\.(pdf|png|jpe?g|webp|gif)$/i.test(file.name);
      if (!validType) {
        showToast(`ไฟล์ "${file.name}" ไม่ใช่ PDF หรือรูปภาพ`, 'warning');
        return;
      }
      if (file.size > CONFIG.MAX_FILE_MB * 1024 * 1024) {
        showToast(`ไฟล์ "${file.name}" เกิน ${CONFIG.MAX_FILE_MB} MB — แนะนำให้อัปโหลดขึ้น Drive แล้ววางลิงก์แทน`, 'warning');
        return;
      }
      state.draftAttachments.push({
        id: `local_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: file.name,
        url: '',
        mimeType: file.type || 'application/pdf',
        size: file.size,
        kind: 'local-file',
        file
      });

      const titleInput = $('doc-form-title');
      if (titleInput && !titleInput.value.trim()) {
        const autoTitle = file.name.replace(/\.[^.]+$/, '').replace(/[_-]+/g, ' ').trim();
        titleInput.value = autoTitle;
        $('doc-form-type').value = inferDocType(autoTitle);
      }
    });
    renderDraftAttachments();
  };

  const addExternalLinkToDraft = () => {
    const nameInput = $('ext-link-name');
    const urlInput = $('ext-link-url');
    const rawUrl = (urlInput.value || '').trim();
    const rawName = (nameInput.value || '').trim();

    if (!rawUrl) {
      showToast('กรุณาวางลิงก์ URL (เช่น https://drive.google.com/...)', 'warning');
      urlInput.focus();
      return;
    }
    if (!/^https?:\/\//i.test(rawUrl)) {
      showToast('ลิงก์ต้องขึ้นต้นด้วย http:// หรือ https://', 'warning');
      urlInput.focus();
      return;
    }

    state.draftAttachments.push({
      id: `link_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
      name: rawName || `ลิงก์เอกสารแนบ ${state.draftAttachments.length + 1}`,
      url: rawUrl,
      driveFileId: '',
      mimeType: '',
      size: 0,
      kind: 'link'
    });

    nameInput.value = '';
    urlInput.value = '';
    renderDraftAttachments();
  };

  const renderDraftAttachments = () => {
    const wrap = $('attachments-list');
    if (!wrap) return;
    if (state.draftAttachments.length === 0) {
      wrap.innerHTML = `<div class="text-xs text-slate-500 py-1">ยังไม่ได้เลือกไฟล์หรือเพิ่มลิงก์แนบ</div>`;
      return;
    }

    wrap.innerHTML = state.draftAttachments.map((att, idx) => {
      const isLink = att.kind === 'link';
      const isNewFile = att.kind === 'local-file';
      const sub = isLink
        ? att.url
        : `${isNewFile ? 'พร้อมอัปโหลดขึ้น Drive' : 'อยู่บน Google Drive แล้ว'}${att.size ? ` • ${formatBytes(att.size)}` : ''}`;
      const icon = isLink ? 'fa-link text-brand-600' : (/^image\//i.test(att.mimeType) ? 'fa-file-image text-sky-600' : 'fa-file-pdf text-rose-600');

      return `
        <div class="flex items-center justify-between gap-3 px-3.5 py-2.5 bg-white rounded-xl border border-slate-200">
          <div class="flex items-center gap-2.5 min-w-0">
            <i class="fa-solid ${icon} text-base shrink-0" aria-hidden="true"></i>
            <div class="min-w-0">
              <div class="text-sm font-semibold text-slate-800 truncate">${escapeHtml(att.name)}</div>
              <div class="text-xs text-slate-500 truncate">${escapeHtml(sub)}</div>
            </div>
          </div>
          <button type="button" data-remove-att="${idx}" aria-label="ลบรายการแนบ ${escapeHtml(att.name)}"
            class="text-slate-400 hover:text-rose-600 p-1.5 rounded-lg cursor-pointer min-h-0 shrink-0">
            <i class="fa-solid fa-trash-can text-sm" aria-hidden="true"></i>
          </button>
        </div>
      `;
    }).join('');
  };

  const renderRecipientUsersGrid = () => {
    const q = ($('recipient-search-input')?.value || '').trim().toLowerCase();
    const sortedUsers = state.users.slice().sort((a, b) =>
      a.department.localeCompare(b.department, 'th') || a.name.localeCompare(b.name, 'th')
    );

    const visible = q
      ? sortedUsers.filter(u => u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q) || u.department.toLowerCase().includes(q))
      : sortedUsers;

    $('recipient-users-grid').innerHTML = visible.length === 0
      ? '<div class="col-span-full text-center text-xs text-slate-400 py-4">ไม่พบรายชื่อที่ค้นหา</div>'
      : visible.map(u => {
          const checked = state.selectedRecipientIds.has(u.id);
          return `
            <label class="flex items-center gap-2.5 p-2.5 rounded-lg border cursor-pointer transition ${checked ? 'bg-brand-50/70 border-brand-300' : 'bg-white border-slate-200 hover:bg-slate-50'}">
              <input type="checkbox" class="recipient-cb w-4 h-4 shrink-0" value="${escapeHtml(u.id)}" ${checked ? 'checked' : ''} />
              <span class="min-w-0 text-xs sm:text-sm leading-tight">
                <span class="block font-semibold text-slate-900 truncate">${escapeHtml(u.name)}</span>
                <span class="block text-xs text-slate-500 truncate">${escapeHtml(u.department)}</span>
              </span>
            </label>
          `;
        }).join('');
  };

  const updateRecipientSummaryAndChips = () => {
    const depts = Array.from(new Set(state.users.map(u => u.department || 'ไม่ระบุ'))).sort((a, b) => a.localeCompare(b, 'th'));
    $('recipient-dept-chips').innerHTML = depts.map(dept => {
      const ids = state.users.filter(u => u.department === dept).map(u => u.id);
      const selCount = ids.filter(id => state.selectedRecipientIds.has(id)).length;
      const cls = selCount === ids.length ? 'is-full' : selCount > 0 ? 'is-partial' : '';
      return `
        <button type="button" data-dept-chip="${escapeHtml(dept)}" class="dept-filter-chip ${cls}">
          <span>${escapeHtml(dept)}</span>
          <span class="text-xs opacity-75">(${selCount}/${ids.length})</span>
        </button>
      `;
    }).join('');

    $('recipient-count-label').textContent = `เลือกผู้รับแล้ว ${state.selectedRecipientIds.size} จาก ${state.users.length} คน`;
  };

  const renderRecipientSelector = () => {
    renderRecipientUsersGrid();
    updateRecipientSummaryAndChips();
  };

  const setDocSaveBusy = (busy, statusText = '', progressPercent = 25) => {
    const wrap = $('doc-save-progress-wrap');
    const txt = $('doc-save-progress-text');
    const bar = $('doc-save-progress-bar');
    const submitBtn = $('doc-save-submit-btn');
    const cancelBtn = $('doc-save-cancel-btn');

    if (busy) state.busyDialogs.add('dialog-doc-form');
    else state.busyDialogs.delete('dialog-doc-form');

    if (wrap) wrap.classList.toggle('hidden', !busy);
    if (txt && statusText) txt.textContent = statusText;
    if (bar) bar.style.width = `${progressPercent}%`;
    if (submitBtn) submitBtn.disabled = busy;
    if (cancelBtn) cancelBtn.disabled = busy;
  };

  const handleSaveDocumentSubmit = async (e) => {
    e.preventDefault();
    if (state.busyDialogs.has('dialog-doc-form')) return;

    const title = ($('doc-form-title').value || '').trim();
    const docType = $('doc-form-type').value || 'หนังสือเวียน';
    const summary = ($('doc-form-summary').value || '').trim();
    const priority = (document.querySelector('input[name="docPriority"]:checked') || {}).value || 'ปกติ';
    const startDate = $('doc-form-start-date').value || '';
    const endDate = $('doc-form-end-date').value || '';
    const targetType = (document.querySelector('input[name="docTargetType"]:checked') || {}).value || 'all';
    const isEdit = Boolean(state.editingDocId);

    if (!title) {
      showToast('กรุณาระบุชื่อเรื่องหนังสือเวียน', 'warning');
      $('doc-form-title').focus();
      return;
    }
    if (!syncDateFieldFromDisplay('doc-form-start-date-display', 'doc-form-start-date', { required: true, fieldKey: 'start' })) {
      $('doc-form-start-date-display').reportValidity();
      $('doc-form-start-date-display').focus();
      return;
    }
    if (!syncDateFieldFromDisplay('doc-form-end-date-display', 'doc-form-end-date', { required: false, fieldKey: 'end' })) {
      $('doc-form-end-date-display').reportValidity();
      $('doc-form-end-date-display').focus();
      return;
    }

    const startDateFinal = $('doc-form-start-date').value || '';
    const endDateFinal = $('doc-form-end-date').value || '';

    if (!startDateFinal) {
      showToast('กรุณาระบุวันที่เริ่มเวียน', 'warning');
      $('doc-form-start-date-display').focus();
      return;
    }
    if (endDateFinal && endDateFinal < startDateFinal) {
      showToast('วันครบกำหนดต้องไม่ก่อนวันที่เริ่มเวียน', 'warning');
      $('doc-form-end-date-display').focus();
      return;
    }

    const pendingLinkUrl = ($('ext-link-url')?.value || '').trim();
    const pendingLinkName = ($('ext-link-name')?.value || '').trim();
    if (pendingLinkUrl) {
      if (!/^https?:\/\//i.test(pendingLinkUrl)) {
        showToast('ลิงก์ที่วางค้างไว้ต้องขึ้นต้นด้วย http:// หรือ https:// (หรือลบออกหากไม่ต้องการแนบ)', 'warning');
        $('ext-link-url').focus();
        return;
      }
      addExternalLinkToDraft();
    } else if (pendingLinkName && state.draftAttachments.length === 0) {
      showToast('กรุณาวาง URL ลิงก์เอกสารคู่กับชื่อลิงก์ หรือเลือกไฟล์แนบ', 'warning');
      $('ext-link-url').focus();
      return;
    }

    if (state.draftAttachments.length === 0) {
      showToast('กรุณาแนบไฟล์หรือเพิ่มลิงก์เอกสารอย่างน้อย 1 รายการ', 'warning');
      return;
    }

    const targetUsers = targetType === 'specific' ? Array.from(state.selectedRecipientIds) : [];
    if (targetType === 'specific' && targetUsers.length === 0) {
      showToast('กรุณาเลือกผู้รับอย่างน้อย 1 คน', 'warning');
      return;
    }

    const clientRef = `cref_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
    const uploadedAttachments = [];
    const localFilesToUpload = state.draftAttachments.filter(a => a.kind === 'local-file');
    let uploadedIndex = 0;

    try {
      setDocSaveBusy(true, 'กำลังเตรียมข้อมูลเอกสาร...', 15);

      // 1. อัปโหลดไฟล์ใหม่ทีละไฟล์ (ป้องกัน Payload ใหญ่เกินไป + รองรับกู้คืนหาก Redirect หลุด)
      for (const item of state.draftAttachments) {
        if (item.kind !== 'local-file') {
          uploadedAttachments.push({
            id: item.id,
            name: item.name,
            url: item.url,
            driveFileId: item.driveFileId || '',
            mimeType: item.mimeType || '',
            size: item.size || 0,
            kind: item.kind
          });
          continue;
        }

        uploadedIndex += 1;
        const pct = Math.round(15 + (uploadedIndex / (localFilesToUpload.length + 1)) * 65);
        setDocSaveBusy(true, `กำลังอัปโหลดไฟล์ ${uploadedIndex}/${localFilesToUpload.length}: ${item.name}...`, pct);

        const uploadTag = `up_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
        const base64 = await fileToDataUrl(item.file);
        let upRes = null;

        try {
          upRes = await apiPost('uploadFile', {
            data: {
              fileName: item.name,
              fileMime: item.mimeType || item.file.type || 'application/pdf',
              fileSize: item.file.size,
              fileBase64: base64,
              uploadTag
            }
          }, { timeout: CONFIG.UPLOAD_TIMEOUT_MS });
        } catch (upErr) {
          if (upErr.network) {
            setDocSaveBusy(true, `กำลังตรวจสอบไฟล์ "${item.name}" บน Google Drive...`, pct + 5);
            await new Promise(r => setTimeout(r, 2000));
            try {
              const foundRes = await apiPost('findUploadedFile', { fileName: item.name, uploadTag });
              if (foundRes && foundRes.status === 'success' && foundRes.attachment) {
                upRes = foundRes;
              }
            } catch { /* fall through to throw original error */ }
          }
          if (!upRes) throw upErr;
        }

        if (upRes && upRes.status === 'success' && upRes.attachment) {
          uploadedAttachments.push(upRes.attachment);
        } else if (upRes && /ไม่พบ.*Action/i.test(String(upRes.message || ''))) {
          throw new Error('Google Apps Script Web App ยังไม่ได้อัปเดตเป็นเวอร์ชันใหม่ (v4.0) — กรุณาไปที่ Deploy > Manage deployments > แก้ไข > เลือก New version > Deploy');
        } else {
          throw new Error((upRes && upRes.message) || `อัปโหลดไฟล์ "${item.name}" ไม่สำเร็จ`);
        }
      }

      // 2. บันทึกข้อมูลเมตาของเอกสารลง Google Sheets
      setDocSaveBusy(true, 'กำลังบันทึกรายการลงฐานข้อมูล Google Sheets...', 90);

      let saveRes = null;
      try {
        saveRes = await apiPost('saveDocument', {
          data: {
            mode: isEdit ? 'edit' : 'create',
            id: isEdit ? state.editingDocId : '',
            clientRef,
            title,
            docType,
            priority,
            summary,
            startDate: startDateFinal,
            endDate: endDateFinal,
            targetType,
            targetUsers,
            attachments: uploadedAttachments
          }
        }, { timeout: CONFIG.REQUEST_TIMEOUT_MS });
      } catch (postErr) {
        // แก้บัค Google Apps Script 302 Redirect Timeout:
        // หากบันทึกใน Sheet สำเร็จแล้วแต่เบราว์เซอร์อ่าน Redirect ไม่ได้ ให้ซิงค์เช็คข้อมูลจริงก่อนแจ้ง Error!
        if (postErr.network) {
          setDocSaveBusy(true, 'กำลังตรวจสอบสถานะการบันทึกจาก Google Sheets...', 95);
          await new Promise(r => setTimeout(r, 1500));
          await syncWithServer({ force: true });
          const verified = state.documents.find(d =>
            (isEdit && d.id === state.editingDocId && d.title === title) ||
            (!isEdit && (d.clientRef === clientRef || (d.title === title && d.startDate === startDateFinal)))
          );
          if (verified) {
            state.docFormInitialSnapshot = '';
            setDocSaveBusy(false);
            closeDialog('dialog-doc-form', { force: true });
            renderActiveWorkspace();
            showToast(`${isEdit ? 'แก้ไข' : 'ส่ง'}หนังสือเวียน "${title}" สำเร็จเรียบร้อยแล้ว`, 'success');
            return;
          }
        }
        throw postErr;
      }

      if (!saveRes || saveRes.status !== 'success') {
        throw new Error((saveRes && saveRes.message) || 'บันทึกหนังสือเวียนไม่สำเร็จ');
      }

      if (saveRes.doc) {
        const normalized = normalizeDoc(saveRes.doc);
        const idx = state.documents.findIndex(d => d.id === normalized.id);
        if (idx >= 0) state.documents[idx] = normalized;
        else state.documents.unshift(normalized);
        saveCache();
      } else {
        await syncWithServer({ force: true });
      }

      state.docFormInitialSnapshot = '';
      setDocSaveBusy(false);
      closeDialog('dialog-doc-form', { force: true });
      renderActiveWorkspace();
      showToast(`${isEdit ? 'บันทึกการแก้ไข' : 'ส่งหนังสือเวียน'} "${title}" เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      setDocSaveBusy(false);
      showToast(err.message || 'เกิดข้อผิดพลาดระหว่างบันทึกเอกสาร', 'error');
    }
  };

  const handleDeleteDocument = async (docId) => {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc || !canManageDocs()) return;

    const stats = getDocStats(doc);
    const ok = await confirmModal({
      title: 'ยืนยันการลบหนังสือเวียน',
      message: `ต้องการลบเรื่อง "${doc.title}" (${doc.id}) หรือไม่?\n\nปัจจุบันมีผู้รับทราบแล้ว ${stats.readCount}/${stats.total} คน การลบจะนำเอกสารออกจากหน้าจอทุกคนและย้ายไฟล์ใน Drive ลงถังขยะ`,
      confirmText: 'ลบหนังสือเวียน',
      tone: 'danger'
    });
    if (!ok) return;

    const backup = state.documents.slice();
    state.documents = state.documents.filter(d => d.id !== docId);
    saveCache();
    renderActiveWorkspace();

    try {
      const res = await apiPost('deleteDocument', { docId });
      if (!res || res.status !== 'success') {
        throw new Error((res && res.message) || 'ลบไม่สำเร็จ');
      }
      showToast(`ลบหนังสือเวียน "${doc.title}" เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      state.documents = backup;
      saveCache();
      renderActiveWorkspace();
      showToast(`ไม่สามารถลบเอกสารได้: ${err.message}`, 'error');
    }
  };

  const handleDefaultSortChange = async (newSort) => {
    if (!canManageDocs()) return;
    const prev = state.systemSortOrder;
    state.systemSortOrder = newSort;
    saveCache();
    renderActiveWorkspace();

    try {
      const res = await apiPost('updateSystemConfig', { data: { documentSortOrder: newSort } });
      if (res && res.status === 'success') {
        showToast('บันทึกค่าเริ่มต้นการเรียงลำดับลง Google Sheets แล้ว', 'success', 2800);
        return;
      }
      const msg = String((res && res.message) || '');
      if (/ไม่พบ.*Action/i.test(msg)) {
        // จัดเรียงให้ในหน้าจอนี้ทันทีโดยไม่เด้งกลับ พร้อมแจ้งเตือนให้อัปเดต Deployment เป็น New version
        showToast('จัดเรียงบนหน้าจอแล้ว (หากต้องการให้ซิงค์ค่านี้กับทุกคนบน Google Sheet กรุณา Deploy Code.gs เป็น New version)', 'warning', 7000);
        return;
      }
      throw new Error(msg || 'บันทึกไม่สำเร็จ');
    } catch (err) {
      state.systemSortOrder = prev;
      saveCache();
      renderActiveWorkspace();
      showToast(`ไม่สามารถเปลี่ยนการเรียงลำดับได้: ${err.message}`, 'error');
    }
  };

  /* ==========================================================================
     15. TRACKING DIALOGS (Per-Document & Per-Person) + CSV EXPORT
     ========================================================================== */
  const getDocTrackingFilteredLists = (doc) => {
    const stats = getDocStats(doc);
    const resolveUser = (id) => state.users.find(u => normId(u.id) === normId(id)) || { id, name: `รหัส ${id}`, department: 'ไม่ระบุ' };

    const unreadUsers = stats.unreadIds.map(resolveUser)
      .sort((a, b) => a.department.localeCompare(b.department, 'th') || a.name.localeCompare(b.name, 'th'));

    const readUsers = stats.readIds.map(id => ({
      ...resolveUser(id),
      ackTime: getReadTimestamp(doc, id)
    })).sort((a, b) => toTimestamp(b.ackTime) - toTimestamp(a.ackTime));

    const q = ($('doc-track-search')?.value || '').trim().toLowerCase();
    const deptVal = $('doc-track-dept-filter')?.value || 'all';
    const matches = (u) =>
      (deptVal === 'all' || u.department === deptVal) &&
      (!q || u.name.toLowerCase().includes(q) || u.id.toLowerCase().includes(q) || u.department.toLowerCase().includes(q));

    return {
      stats,
      unreadUsers,
      readUsers,
      filteredUnread: unreadUsers.filter(matches),
      filteredRead: readUsers.filter(matches),
      hasFilter: Boolean(q || deptVal !== 'all'),
      deptVal,
      q
    };
  };

  const openDocTrackingDialog = (docId) => {
    const doc = state.documents.find(d => d.id === docId);
    if (!doc) return;
    state.trackingDocId = docId;
    const stats = getDocStats(doc);
    state.docTrackTab = stats.unreadCount > 0 ? 'unread' : 'read';
    $('doc-track-search').value = '';
    populateDepartmentSelect('doc-track-dept-filter', 'ทุกกลุ่มงาน / ตำแหน่ง');
    if ($('doc-track-dept-filter')) $('doc-track-dept-filter').value = 'all';
    renderDocTrackingDialog();
    openDialog('dialog-doc-tracking');
  };

  const renderDocTrackingDialog = () => {
    const doc = state.documents.find(d => d.id === state.trackingDocId);
    if (!doc) return;

    populateDepartmentSelect('doc-track-dept-filter', 'ทุกกลุ่มงาน / ตำแหน่ง');
    const {
      stats,
      unreadUsers,
      readUsers,
      filteredUnread,
      filteredRead,
      hasFilter
    } = getDocTrackingFilteredLists(doc);

    $('doc-track-title').textContent = doc.title;
    $('doc-track-subtitle').textContent = `${doc.id} • ครบกำหนด ${formatThaiDate(doc.endDate)}`;
    $('doc-track-stat-total').textContent = String(stats.total);
    $('doc-track-stat-read').textContent = `${stats.readCount} (${stats.percent}%)`;
    $('doc-track-stat-unread').textContent = String(stats.unreadCount);
    $('doc-track-badge-unread').textContent = String(unreadUsers.length);
    $('doc-track-badge-read').textContent = String(readUsers.length);

    $('doc-track-tab-unread').setAttribute('aria-selected', String(state.docTrackTab === 'unread'));
    $('doc-track-tab-read').setAttribute('aria-selected', String(state.docTrackTab === 'read'));

    const copyLabel = $('copy-doc-unread-label');
    if (copyLabel) {
      copyLabel.textContent = hasFilter
        ? `คัดลอกคนยังไม่อ่านตามตัวกรอง (${filteredUnread.length})`
        : `คัดลอกรายชื่อคนยังไม่อ่าน${unreadUsers.length ? ` (${unreadUsers.length})` : ''}`;
    }

    const activeList = state.docTrackTab === 'unread' ? filteredUnread : filteredRead;

    const container = $('doc-track-list');
    if (activeList.length === 0) {
      container.innerHTML = `<div class="text-center py-8 text-sm text-slate-500">${
        hasFilter ? 'ไม่พบรายชื่อตามเงื่อนไขที่เลือก' : (state.docTrackTab === 'unread' ? 'ยอดเยี่ยม! บุคลากรทุกคนอ่านครบ 100% แล้ว' : 'ยังไม่มีผู้กดรับทราบเอกสารนี้')
      }</div>`;
      return;
    }

    container.innerHTML = activeList.map(u => `
      <div class="flex items-center justify-between gap-3 px-3.5 py-2.5 rounded-xl border border-slate-200 bg-white">
        <div class="min-w-0">
          <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(u.name)}</div>
          <div class="text-xs text-slate-500 truncate">${escapeHtml(u.department)} • รหัส ${escapeHtml(u.id)}</div>
        </div>
        ${state.docTrackTab === 'unread'
          ? '<span class="px-2.5 py-1 rounded-full text-xs font-semibold bg-rose-50 text-rose-700 border border-rose-200 shrink-0">ยังไม่อ่าน</span>'
          : `<div class="text-right shrink-0">
               <span class="px-2.5 py-0.5 rounded-full text-xs font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">อ่านแล้ว</span>
               <div class="text-[11px] text-slate-500 mt-0.5">${u.ackTime ? escapeHtml(formatThaiDateTime(u.ackTime)) : '-'}</div>
             </div>`
        }
      </div>
    `).join('');
  };

  const openPersonTrackingDialog = (userId) => {
    const user = state.users.find(u => normId(u.id) === normId(userId));
    if (!user) return;
    state.trackingPersonId = user.id;
    const summary = getPersonReadingSummary(user.id);
    state.personTrackTab = summary.unread.length > 0 ? 'unread' : 'read';
    renderPersonTrackingDialog();
    openDialog('dialog-person-tracking');
  };

  const renderPersonTrackingDialog = () => {
    const user = state.users.find(u => normId(u.id) === normId(state.trackingPersonId));
    if (!user) return;
    const summary = getPersonReadingSummary(user.id);

    $('person-track-title').textContent = user.name;
    $('person-track-subtitle').textContent = `รหัส ${user.id} • ${user.department} • อัตราการอ่าน ${summary.rate}%`;
    $('person-track-stat-total').textContent = String(summary.total);
    $('person-track-stat-read').textContent = String(summary.read.length);
    $('person-track-stat-unread').textContent = String(summary.unread.length);
    $('person-track-badge-unread').textContent = String(summary.unread.length);
    $('person-track-badge-read').textContent = String(summary.read.length);

    $('person-track-tab-unread').setAttribute('aria-selected', String(state.personTrackTab === 'unread'));
    $('person-track-tab-read').setAttribute('aria-selected', String(state.personTrackTab === 'read'));

    const docs = sortDocumentsList(state.personTrackTab === 'unread' ? summary.unread : summary.read, 'date-desc');
    const listEl = $('person-track-list');

    if (docs.length === 0) {
      listEl.innerHTML = `<div class="text-center py-8 text-sm text-slate-500">${
        state.personTrackTab === 'unread' ? 'บุคลากรท่านนี้อ่านหนังสือเวียนครบทุกเรื่องแล้ว' : 'ยังไม่มีประวัติการอ่านหนังสือเวียน'
      }</div>`;
      return;
    }

    listEl.innerHTML = docs.map(doc => {
      const ackTime = getReadTimestamp(doc, user.id);
      const days = daysUntil(doc.endDate);
      const overdue = state.personTrackTab === 'unread' && days !== null && days < 0;
      return `
        <div class="p-3.5 rounded-xl border ${overdue ? 'border-rose-200 bg-rose-50/30' : 'border-slate-200 bg-white'} flex items-center justify-between gap-3">
          <div class="min-w-0">
            <div class="flex items-center gap-1.5 flex-wrap text-xs mb-0.5">
              <span class="font-semibold text-slate-500">${escapeHtml(doc.id)}</span>
              <span class="text-brand-700 font-semibold">${escapeHtml(doc.docType)}</span>
              ${overdue ? `<span class="text-rose-600 font-semibold">• เกินกำหนด ${Math.abs(days)} วัน</span>` : ''}
            </div>
            <div class="text-sm font-semibold text-slate-900 truncate">${escapeHtml(doc.title)}</div>
            <div class="text-xs text-slate-500 mt-0.5">
              ${state.personTrackTab === 'unread'
                ? `ครบกำหนด: ${escapeHtml(formatThaiDate(doc.endDate))}`
                : `กดรับทราบเมื่อ: ${ackTime ? escapeHtml(formatThaiDateTime(ackTime)) : 'รับทราบแล้ว'}`}
            </div>
          </div>
          <button type="button" data-open-doc="${escapeHtml(doc.id)}"
            class="px-3 py-1.5 rounded-lg border border-slate-300 hover:bg-slate-50 text-xs font-semibold text-slate-700 shrink-0 cursor-pointer min-h-0">
            เปิดดูไฟล์
          </button>
        </div>
      `;
    }).join('');
  };

  const refreshOpenTrackingModals = () => {
    if ($('dialog-doc-tracking')?.open && state.trackingDocId) renderDocTrackingDialog();
    if ($('dialog-person-tracking')?.open && state.trackingPersonId) renderPersonTrackingDialog();
  };

  const copyDocUnreadList = async () => {
    const doc = state.documents.find(d => d.id === state.trackingDocId);
    if (!doc) return;
    const { unreadUsers, filteredUnread, hasFilter, deptVal } = getDocTrackingFilteredLists(doc);
    if (unreadUsers.length === 0) {
      showToast('ทุกคนอ่านเอกสารนี้ครบแล้ว', 'info');
      return;
    }
    const targetUsers = hasFilter ? filteredUnread : unreadUsers;
    if (targetUsers.length === 0) {
      showToast('ไม่พบรายชื่อผู้ยังไม่อ่านตามตัวกรองที่เลือก', 'info');
      return;
    }
    const names = targetUsers.map((u, i) => `${i + 1}. ${u.name}${u.department ? ` (${u.department})` : ''}`);
    const filterLine = deptVal !== 'all' ? `\nกลุ่มงาน: ${deptVal}` : '';
    const urlLine = /^https?:/.test(location.href) ? `\nลิงก์เข้าระบบ: ${location.origin}${location.pathname}` : '';
    const msg = `แจ้งเตือนหนังสือเวียนรอรับทราบ\nเรื่อง: ${doc.title} (${doc.id})\nกำหนดอ่าน: ${formatThaiDate(doc.endDate)}${filterLine}\n\nรายชื่อผู้ที่ยังไม่ได้กดรับทราบ (${names.length} ท่าน):\n${names.join('\n')}${urlLine}`;
    const ok = await copyText(msg);
    showToast(ok ? 'คัดลอกรายชื่อแล้ว นำไปวางใน LINE กลุ่มได้ทันที' : 'ไม่สามารถคัดลอกข้อความได้', ok ? 'success' : 'warning');
  };

  const copyPersonUnreadReminder = async () => {
    const user = state.users.find(u => normId(u.id) === normId(state.trackingPersonId));
    if (!user) return;
    const { unread } = getPersonReadingSummary(user.id);
    if (unread.length === 0) {
      showToast(`${user.name} อ่านเอกสารครบทุกเรื่องแล้ว`, 'info');
      return;
    }
    const items = unread.map((d, i) => `${i + 1}. [${d.id}] ${d.title} (ครบกำหนด: ${formatThaiDate(d.endDate)})`).join('\n');
    const urlLine = /^https?:/.test(location.href) ? `\nเข้าระบบด้วยรหัสพนักงาน (${user.id}): ${location.origin}${location.pathname}` : '';
    const msg = `เรียน ${user.name}\nมีหนังสือเวียนรอท่านเปิดอ่านและกดรับทราบ จำนวน ${unread.length} เรื่อง ดังนี้:\n${items}${urlLine}`;
    const ok = await copyText(msg);
    showToast(ok ? 'คัดลอกข้อความแจ้งเตือนรายบุคคลแล้ว' : 'คัดลอกไม่สำเร็จ', ok ? 'success' : 'warning');
  };

  const exportSingleDocCsv = () => {
    const doc = state.documents.find(d => d.id === state.trackingDocId);
    if (!doc) return;
    const stats = getDocStats(doc);
    const rows = [
      ['รหัสเอกสาร', doc.id],
      ['ชื่อเรื่อง', doc.title],
      ['ประเภท', doc.docType],
      ['ความเร่งด่วน', doc.priority],
      ['วันที่เริ่มเวียน', formatThaiDate(doc.startDate)],
      ['วันครบกำหนด', formatThaiDate(doc.endDate)],
      ['สรุปผลการอ่าน', `อ่านแล้ว ${stats.readCount} จาก ${stats.total} คน (${stats.percent}%)`],
      [],
      ['ลำดับ', 'รหัสพนักงาน', 'ชื่อ-นามสกุล', 'กลุ่มงาน', 'สถานะ', 'วันเวลาที่กดรับทราบ']
    ];
    stats.targetList.forEach((uid, idx) => {
      const u = state.users.find(x => normId(x.id) === normId(uid)) || { id: uid, name: `รหัส ${uid}`, department: '' };
      const read = isReadBy(doc, uid);
      const t = read ? getReadTimestamp(doc, uid) : '';
      rows.push([idx + 1, u.id, u.name, u.department, read ? 'อ่านแล้ว' : 'ยังไม่อ่าน', t ? formatThaiDateTime(t) : '-']);
    });
    downloadCsv(`HQD-${doc.id}-รายงานการอ่าน.csv`, rows);
    showToast('ส่งออกไฟล์ CSV เรียบร้อยแล้ว', 'success');
  };

  const exportAllMatrixCsv = () => {
    const docs = sortDocumentsList(state.documents, 'date-desc');
    if (docs.length === 0) {
      showToast('ยังไม่มีหนังสือเวียนสำหรับส่งออกรายงาน', 'info');
      return;
    }
    const header = ['รหัสพนักงาน', 'ชื่อ-นามสกุล', 'กลุ่มงาน', 'ได้รับมอบหมาย', 'อ่านแล้ว', 'ยังไม่อ่าน', 'อัตราการอ่าน (%)', ...docs.map(d => `${d.id} ${d.title}`)];
    const body = state.users.map(u => {
      const s = getPersonReadingSummary(u.id);
      return [
        u.id, u.name, u.department, s.total, s.read.length, s.unread.length, `${s.rate}%`,
        ...docs.map(d => {
          if (!isAssignedTo(d, u.id)) return 'ไม่ได้รับมอบหมาย';
          if (!isReadBy(d, u.id)) return 'ยังไม่อ่าน';
          const t = getReadTimestamp(d, u.id);
          return t ? `อ่านแล้ว (${formatThaiDateTime(t)})` : 'อ่านแล้ว';
        })
      ];
    });
    downloadCsv(`HQD-สรุปการอ่านหนังสือเวียน-${toYMD(new Date())}.csv`, [header, ...body]);
    showToast('ดาวน์โหลดรายงานรวม (เปิดใน Excel ได้ทันที) เรียบร้อยแล้ว', 'success');
  };

  /* ==========================================================================
     16. WORKSPACE 3: USER & ADMIN ROLE SETTINGS (SUPER ADMIN ONLY)
     ========================================================================== */
  const renderManageUsersWorkspace = () => {
    if (!isSuperAdmin()) return;

    populateDepartmentSelect('user-mgmt-dept-filter', 'ทุกกลุ่มงาน / ตำแหน่ง');

    const superAdmins = state.users.filter(u => u.role === 'superadmin');
    const admins = state.users.filter(u => u.role === 'admin');
    const regularUsers = state.users.filter(u => u.role === 'user');

    // 1. Render Admin Roster Spotlight Panel (ใครเป็นแอดมินบ้าง กี่คน)
    const renderAdminChip = (u, isSuper) => `
      <div class="inline-flex items-center gap-2.5 px-3.5 py-2 rounded-xl border ${isSuper ? 'bg-amber-50/70 border-amber-300' : 'bg-brand-50/60 border-brand-200'}">
        <div>
          <div class="text-sm font-semibold text-slate-900">${escapeHtml(u.name)}</div>
          <div class="text-xs text-slate-500">${escapeHtml(u.id)} • ${isSuper ? 'Super Admin' : 'Admin ส่งหนังสือ'}</div>
        </div>
        ${(!isSuper || superAdmins.length > 1) ? `
          <button type="button" data-quick-demote="${escapeHtml(u.id)}"
            class="text-xs font-semibold text-rose-600 hover:text-rose-800 px-2 py-1 rounded-md hover:bg-rose-50 cursor-pointer min-h-0"
            title="ยกเลิกสิทธิ์แอดมิน เปลี่ยนกลับเป็น User ทั่วไป">
            ยกเลิกสิทธิ์
          </button>
        ` : ''}
      </div>
    `;

    $('admin-roster-panel').innerHTML = `
      <div class="flex flex-col md:flex-row md:items-center justify-between gap-2 pb-4 border-b border-slate-100">
        <div>
          <h2 class="text-base font-bold text-slate-900">สรุปผู้ถือสิทธิ์ดูแลระบบปัจจุบัน (รวม ${superAdmins.length + admins.length} คน)</h2>
          <p class="text-xs sm:text-sm text-slate-500">Super Admin ${superAdmins.length} คน • Admin ผู้ส่งหนังสือ ${admins.length} คน • บุคลากรทั่วไป ${regularUsers.length} คน</p>
        </div>
      </div>
      <div class="pt-4 flex flex-wrap gap-2.5">
        ${superAdmins.map(u => renderAdminChip(u, true)).join('')}
        ${admins.map(u => renderAdminChip(u, false)).join('')}
        ${admins.length === 0 ? '<span class="text-xs text-slate-500 self-center">ขณะนี้ยังไม่มี Admin ส่งหนังสือเพิ่มเติม (สามารถเลือกแต่งตั้งจากตารางด้านล่างได้ทันที)</span>' : ''}
      </div>
    `;

    // 2. Filter & Render Personnel Table
    const q = ($('user-mgmt-search')?.value || '').trim().toLowerCase();
    const deptVal = $('user-mgmt-dept-filter')?.value || 'all';
    const roleVal = $('user-mgmt-role-filter')?.value || 'all';

    let list = state.users.slice();
    if (q) {
      list = list.filter(u =>
        u.id.toLowerCase().includes(q) ||
        u.name.toLowerCase().includes(q) ||
        u.department.toLowerCase().includes(q) ||
        u.email.toLowerCase().includes(q)
      );
    }
    if (deptVal !== 'all') list = list.filter(u => u.department === deptVal);
    if (roleVal !== 'all') list = list.filter(u => u.role === roleVal);

    const roleOrder = { superadmin: 0, admin: 1, user: 2 };
    list.sort((a, b) => (roleOrder[a.role] - roleOrder[b.role]) || a.name.localeCompare(b.name, 'th'));

    $('users-mgmt-summary').textContent = `แสดง ${list.length} จากทั้งหมด ${state.users.length} คน`;

    const tbody = $('users-mgmt-tbody');
    if (list.length === 0) {
      tbody.innerHTML = `<tr><td colspan="6" class="text-center py-10 text-slate-500 text-sm">ไม่พบรายชื่อผู้ใช้งานที่ค้นหา</td></tr>`;
      return;
    }

    const me = meId();
    tbody.innerHTML = list.map(u => {
      const isMe = normId(u.id) === normId(me);
      const s = getPersonReadingSummary(u.id);
      return `
        <tr>
          <th scope="row" class="font-semibold text-slate-800 whitespace-nowrap">${escapeHtml(u.id)}</th>
          <td data-label="ชื่อ - นามสกุล" class="font-semibold text-slate-900">
            ${escapeHtml(u.name)}
            ${isMe ? '<span class="ml-1 text-xs font-semibold text-brand-700">(ท่าน)</span>' : ''}
            ${u.email ? `<div class="text-xs font-normal text-slate-500">${escapeHtml(u.email)}</div>` : ''}
          </td>
          <td data-label="กลุ่มงาน" class="text-sm text-slate-600">${escapeHtml(u.department)}</td>
          <td data-label="สถานะการอ่าน" class="text-center text-xs">
            ${s.unread.length === 0
              ? '<span class="px-2.5 py-0.5 rounded-full font-semibold bg-emerald-50 text-emerald-700 border border-emerald-200">อ่านครบ</span>'
              : `<span class="px-2.5 py-0.5 rounded-full font-semibold bg-rose-50 text-rose-700 border border-rose-200">ค้าง ${s.unread.length} เรื่อง</span>`
            }
          </td>
          <td data-label="ระดับสิทธิ์">
            <select data-role-select="${escapeHtml(u.id)}" aria-label="เปลี่ยนสิทธิ์ของ ${escapeHtml(u.name)}"
              class="px-3 py-1.5 rounded-lg border text-xs sm:text-sm font-semibold cursor-pointer min-h-[36px] outline-none ${
                u.role === 'superadmin'
                  ? 'bg-amber-50 text-amber-900 border-amber-300'
                  : u.role === 'admin'
                    ? 'bg-brand-50 text-brand-800 border-brand-200'
                    : 'bg-white text-slate-700 border-slate-300'
              }">
              <option value="user" ${u.role === 'user' ? 'selected' : ''}>User (ผู้รับทั่วไป)</option>
              <option value="admin" ${u.role === 'admin' ? 'selected' : ''}>Admin (ส่งหนังสือ)</option>
              <option value="superadmin" ${u.role === 'superadmin' ? 'selected' : ''}>Super Admin</option>
            </select>
          </td>
          <td data-label="จัดการ" class="text-right whitespace-nowrap">
            <div class="inline-flex items-center gap-1">
              <button type="button" data-user-cmd="edit" data-id="${escapeHtml(u.id)}"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 hover:bg-slate-100 text-slate-700 text-xs font-semibold cursor-pointer min-h-0">
                แก้ไข
              </button>
              <button type="button" data-user-cmd="delete" data-id="${escapeHtml(u.id)}" ${isMe ? 'disabled' : ''}
                class="px-2.5 py-1.5 rounded-lg border border-rose-200 hover:bg-rose-50 text-rose-600 text-xs font-semibold cursor-pointer min-h-0 ${isMe ? 'opacity-40 cursor-not-allowed' : ''}">
                ลบ
              </button>
            </div>
          </td>
        </tr>
      `;
    }).join('');
  };

  const changeUserRole = async (userId, newRole) => {
    if (!isSuperAdmin()) return;
    const user = state.users.find(u => normId(u.id) === normId(userId));
    if (!user || user.role === newRole) return;

    const superCount = state.users.filter(u => u.role === 'superadmin').length;
    if (user.role === 'superadmin' && newRole !== 'superadmin' && superCount <= 1) {
      showToast('ระบบต้องมี Super Admin อย่างน้อย 1 คน ไม่สามารถลดสิทธิ์ได้', 'warning');
      renderManageUsersWorkspace();
      return;
    }

    if (normId(user.id) === normId(meId()) && newRole !== 'superadmin') {
      const ok = await confirmModal({
        title: 'ยืนยันการลดสิทธิ์ของตนเอง',
        message: 'หากท่านเปลี่ยนสิทธิ์ของตนเองออกจาก Super Admin ท่านจะไม่เห็นหน้าตั้งค่าผู้ใช้งานอีก ต้องการดำเนินการต่อหรือไม่?',
        confirmText: 'ยืนยันเปลี่ยนสิทธิ์',
        tone: 'warning'
      });
      if (!ok) {
        renderManageUsersWorkspace();
        return;
      }
    }

    const prevRole = user.role;
    user.role = newRole;
    saveCache();
    renderManageUsersWorkspace();

    try {
      const res = await apiPost('updateUserRole', { userId: user.id, role: newRole });
      if (!res || res.status !== 'success') {
        const msg = String((res && res.message) || 'อัปเดตสิทธิ์ไม่สำเร็จ');
        if (/ไม่พบ.*Action/i.test(msg)) {
          throw new Error('Web App URL ของ Apps Script ยังชี้ไปที่เวอร์ชันเก่า — กรุณาไปที่ Deploy > Manage deployments > แก้ไข (ดินสอ) > เลือก New version > Deploy');
        }
        throw new Error(msg);
      }
      showToast(`ตั้งค่าสิทธิ์ของ ${user.name} เป็น ${ROLE_LABELS[newRole]} และซิงค์ลง Google Sheet แล้ว`, 'success');
      if (normId(user.id) === normId(meId())) {
        reconcileCurrentUser();
      }
    } catch (err) {
      user.role = prevRole;
      saveCache();
      renderManageUsersWorkspace();
      showToast(`ไม่สามารถเปลี่ยนสิทธิ์ได้: ${err.message}`, 'error', 7500);
    }
  };

  const openUserEditorDialog = (mode = 'add', userId = '') => {
    if (!isSuperAdmin()) return;
    const form = $('user-editor-form');
    form.reset();
    $('user-edit-mode').value = mode;

    const idInput = $('user-input-id');
    const existing = mode === 'edit' ? state.users.find(u => normId(u.id) === normId(userId)) : null;

    const depts = Array.from(new Set(state.users.map(u => u.department).filter(Boolean))).sort((a, b) => a.localeCompare(b, 'th'));
    $('dept-datalist').innerHTML = depts.map(d => `<option value="${escapeHtml(d)}"></option>`).join('');

    if (existing) {
      $('user-form-title').textContent = `แก้ไขข้อมูลบุคลากร (${existing.id})`;
      idInput.value = existing.id;
      idInput.readOnly = true;
      idInput.classList.add('bg-slate-100');
      $('user-input-name').value = existing.name;
      $('user-input-dept').value = existing.department;
      $('user-input-email').value = existing.email || '';
      document.querySelectorAll('input[name="userRole"]').forEach(r => { r.checked = r.value === existing.role; });
    } else {
      $('user-form-title').textContent = 'เพิ่มบุคลากรใหม่';
      idInput.readOnly = false;
      idInput.classList.remove('bg-slate-100');
      document.querySelectorAll('input[name="userRole"]').forEach(r => { r.checked = r.value === 'user'; });
    }

    openDialog('dialog-user-form');
  };

  const handleSaveUserSubmit = async (e) => {
    e.preventDefault();
    if (!isSuperAdmin() || state.busyDialogs.has('dialog-user-form')) return;

    const mode = $('user-edit-mode').value;
    const id = padStaffId($('user-input-id').value);
    const name = ($('user-input-name').value || '').trim();
    const department = ($('user-input-dept').value || '').trim();
    const email = ($('user-input-email').value || '').trim();
    const role = normalizeRole((document.querySelector('input[name="userRole"]:checked') || {}).value || 'user');

    if (!id || !name || !department) {
      showToast('กรุณากรอกรหัสพนักงาน ชื่อ-นามสกุล และกลุ่มงานให้ครบถ้วน', 'warning');
      return;
    }

    if (mode === 'add' && state.users.some(u => normId(u.id) === normId(id))) {
      showToast(`รหัสพนักงาน "${id}" มีอยู่ในระบบแล้ว`, 'error');
      return;
    }

    const existing = state.users.find(u => normId(u.id) === normId(id));
    if (mode === 'edit' && existing && existing.role === 'superadmin' && role !== 'superadmin') {
      const superCount = state.users.filter(u => u.role === 'superadmin').length;
      if (superCount <= 1) {
        showToast('ระบบต้องมี Super Admin อย่างน้อย 1 คน', 'warning');
        return;
      }
    }

    const btn = $('user-form-submit-btn');
    btn.disabled = true;
    state.busyDialogs.add('dialog-user-form');

    try {
      const action = mode === 'add' ? 'addUser' : 'updateUser';
      const res = await apiPost(action, { mode, data: { id, name, department, email, role } });
      if (!res || res.status !== 'success') throw new Error((res && res.message) || 'บันทึกไม่สำเร็จ');

      if (mode === 'add') {
        state.users.push({ id, name, department, email, role });
      } else if (existing) {
        Object.assign(existing, { name, department, email, role });
      }

      saveCache();
      state.busyDialogs.delete('dialog-user-form');
      closeDialog('dialog-user-form', { force: true });
      reconcileCurrentUser();
      renderManageUsersWorkspace();
      showToast(`${mode === 'add' ? 'เพิ่มบุคลากร' : 'อัปเดตข้อมูล'} "${name}" เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      showToast(`ไม่สามารถบันทึกข้อมูลได้: ${err.message}`, 'error');
    } finally {
      btn.disabled = false;
      state.busyDialogs.delete('dialog-user-form');
    }
  };

  const handleDeleteUser = async (userId) => {
    if (!isSuperAdmin()) return;
    const user = state.users.find(u => normId(u.id) === normId(userId));
    if (!user) return;
    if (normId(user.id) === normId(meId())) {
      showToast('ไม่สามารถลบบัญชีของตนเองได้', 'warning');
      return;
    }
    if (user.role === 'superadmin' && state.users.filter(u => u.role === 'superadmin').length <= 1) {
      showToast('ระบบต้องมี Super Admin อย่างน้อย 1 คน', 'warning');
      return;
    }

    const ok = await confirmModal({
      title: 'ยืนยันการลบบุคลากร',
      message: `ต้องการลบ "${user.name}" (รหัส ${user.id}) ออกจากฐานข้อมูลหรือไม่?`,
      confirmText: 'ลบรายชื่อ',
      tone: 'danger'
    });
    if (!ok) return;

    const backup = state.users.slice();
    state.users = state.users.filter(u => normId(u.id) !== normId(userId));
    saveCache();
    renderManageUsersWorkspace();

    try {
      const res = await apiPost('deleteUser', { userId: user.id });
      if (!res || res.status !== 'success') throw new Error((res && res.message) || 'ลบไม่สำเร็จ');
      showToast(`ลบรายชื่อ "${user.name}" เรียบร้อยแล้ว`, 'success');
    } catch (err) {
      state.users = backup;
      saveCache();
      renderManageUsersWorkspace();
      showToast(`ไม่สามารถลบรายชื่อได้: ${err.message}`, 'error');
    }
  };

  /* ==========================================================================
     17. FONT ACCESSIBILITY SIZER (ก / ก+ / ก++)
     ========================================================================== */
  const setFontScale = (scale) => {
    const valid = ['sm', 'md', 'lg'].includes(scale) ? scale : 'md';
    document.documentElement.classList.remove('font-scale-sm', 'font-scale-md', 'font-scale-lg');
    document.documentElement.classList.add(`font-scale-${valid}`);
    localStorage.setItem(CONFIG.STORAGE_FONT, valid);

    ['sm', 'md', 'lg'].forEach(s => {
      const active = s === valid;
      const dBtn = $(`font-size-${s}`);
      if (dBtn) {
        dBtn.setAttribute('aria-pressed', String(active));
        dBtn.classList.toggle('bg-white', active);
        dBtn.classList.toggle('text-brand-700', active);
        dBtn.classList.toggle('shadow-sm', active);
        dBtn.classList.toggle('text-slate-600', !active);
      }
      document.querySelectorAll(`[data-font-mobile="${s}"]`).forEach(mBtn => {
        mBtn.setAttribute('aria-pressed', String(active));
        mBtn.classList.toggle('bg-white', active);
        mBtn.classList.toggle('text-brand-700', active);
        mBtn.classList.toggle('shadow-sm', active);
        mBtn.classList.toggle('text-slate-600', !active);
      });
    });
  };

  /* ==========================================================================
     18. EVENT LISTENERS & INITIALIZATION
     ========================================================================== */
  const resetInboxFilters = () => {
    if ($('inbox-search-input')) $('inbox-search-input').value = '';
    if ($('inbox-type-filter')) $('inbox-type-filter').value = 'all';
    if ($('inbox-priority-filter')) $('inbox-priority-filter').value = 'all';
    if ($('inbox-sort-select')) $('inbox-sort-select').value = 'system';
  };

  const resetManageDocFilters = () => {
    if ($('manage-doc-search')) $('manage-doc-search').value = '';
    if ($('manage-doc-type-filter')) $('manage-doc-type-filter').value = 'all';
    if ($('manage-doc-target-filter')) $('manage-doc-target-filter').value = 'all';
    if ($('manage-doc-state-filter')) $('manage-doc-state-filter').value = 'all';
  };

  const bindEvents = () => {
    on('login-form', 'submit', handleLoginSubmit);
    on('login-id', 'input', () => setLoginError(''));

    on('logout-btn', 'click', async () => {
      const pending = getPendingAcks().filter(p => normId(p.userId) === normId(meId())).length;
      if (pending > 0) {
        const ok = await confirmModal({
          title: 'มีรายการรับทราบรอซิงค์',
          message: `มีรายการรับทราบ ${pending} เรื่องที่กำลังรอส่งขึ้น Google Sheets ท่านต้องการออกจากระบบเลยหรือไม่?`,
          confirmText: 'ออกจากระบบ',
          tone: 'warning'
        });
        if (!ok) return;
      }
      logout();
    });

    on('manual-refresh-btn', 'click', async () => {
      const ok = await syncWithServer({ force: true });
      showToast(ok ? 'ซิงค์ข้อมูลล่าสุดจาก Google Sheets เรียบร้อยแล้ว' : 'ยังไม่สามารถเชื่อมต่อเซิร์ฟเวอร์ได้', ok ? 'success' : 'warning', 2800);
    });

    // Mode switcher buttons (Desktop, Mobile, & Brand Home Icon)
    on('brand-home-btn', 'click', () => switchWorkspaceMode('inbox'));
    document.querySelectorAll('[data-mode]').forEach(btn => {
      btn.addEventListener('click', () => switchWorkspaceMode(btn.getAttribute('data-mode')));
    });

    // Font scale controls
    ['sm', 'md', 'lg'].forEach(s => {
      on(`font-size-${s}`, 'click', () => setFontScale(s));
      document.querySelectorAll(`[data-font-mobile="${s}"]`).forEach(b => {
        b.addEventListener('click', () => setFontScale(s));
      });
    });

    // --- Inbox Events ---
    document.querySelectorAll('[data-inbox-tab]').forEach(tab => {
      tab.addEventListener('click', () => {
        state.inboxTab = tab.getAttribute('data-inbox-tab');
        renderPersonalInbox();
      });
    });

    on('inbox-kpi-grid', 'click', (e) => {
      const card = e.target.closest('[data-inbox-kpi]');
      if (!card) return;
      const key = card.getAttribute('data-inbox-kpi');
      resetInboxFilters();
      if (key === 'read') state.inboxTab = 'read';
      else if (key === 'urgent') {
        state.inboxTab = 'unread';
        $('inbox-sort-select').value = 'deadline';
      } else {
        state.inboxTab = 'unread';
      }
      renderPersonalInbox();
    });

    on('inbox-search-input', 'input', debounce(renderPersonalInbox, 120));
    on('inbox-type-filter', 'change', renderPersonalInbox);
    on('inbox-priority-filter', 'change', renderPersonalInbox);
    on('inbox-sort-select', 'change', renderPersonalInbox);
    on('inbox-reset-btn', 'click', () => { resetInboxFilters(); renderPersonalInbox(); });

    on('inbox-docs-grid', 'click', (e) => {
      const btn = e.target.closest('[data-open-doc]');
      if (btn) {
        openViewerDialog(btn.getAttribute('data-open-doc'));
        return;
      }
      if (e.target.closest('button, a, input, select, textarea, label')) return;
      const sel = window.getSelection ? String(window.getSelection()).trim() : '';
      if (sel.length > 0) return;
      const card = e.target.closest('[data-card-open-doc]');
      if (card) openViewerDialog(card.getAttribute('data-card-open-doc'));
    });

    on('inbox-empty-state', 'click', (e) => {
      const btn = e.target.closest('[data-inbox-empty]');
      if (!btn) return;
      const act = btn.getAttribute('data-inbox-empty');
      if (act === 'reset') { resetInboxFilters(); renderPersonalInbox(); }
      if (act === 'go-read') { state.inboxTab = 'read'; renderPersonalInbox(); }
    });

    // --- Viewer Dialog Events ---
    on('viewer-attachments-bar', 'click', (e) => {
      const btn = e.target.closest('[data-viewer-att]');
      if (!btn || !state.viewingDocId) return;
      const idx = Number(btn.getAttribute('data-viewer-att'));
      const doc = state.documents.find(d => d.id === state.viewingDocId);
      if (doc) {
        renderViewerAttachmentTabs(doc, idx);
        renderViewerAttachmentContent(doc, idx);
      }
    });

    on('viewer-action-slot', 'click', (e) => {
      const btn = e.target.closest('#viewer-ack-btn');
      if (btn && state.viewingDocId) {
        acknowledgeCurrentDoc(state.viewingDocId);
      }
    });

    on('viewer-iframe', 'load', () => {
      if ($('viewer-iframe')?.getAttribute('src') !== 'about:blank') setViewerLoading(false);
    });
    on('viewer-iframe', 'error', () => setViewerLoading(false));
    on('viewer-image', 'load', () => {
      if ($('viewer-image')?.getAttribute('src')) setViewerLoading(false);
    });
    on('viewer-image', 'error', () => setViewerLoading(false));

    // --- Manage Docs Workspace Events ---
    on('open-create-doc-btn', 'click', () => openDocEditorModal('create'));
    on('export-all-csv-btn', 'click', exportAllMatrixCsv);
    on('admin-sort-default-select', 'change', (e) => handleDefaultSortChange(e.target.value));

    on('manage-kpi-grid', 'click', (e) => {
      const card = e.target.closest('[data-manage-kpi]');
      if (!card) return;
      const key = card.getAttribute('data-manage-kpi');
      if (key === 'staff') {
        state.manageSubTab = 'staff';
      } else {
        state.manageSubTab = 'docs';
        resetManageDocFilters();
        if ($('manage-doc-state-filter')) {
          $('manage-doc-state-filter').value = key === 'all' ? 'all' : key;
        }
      }
      renderManageDocsWorkspace();
    });

    document.querySelectorAll('[data-manage-tab]').forEach(tab => {
      tab.addEventListener('click', () => {
        state.manageSubTab = tab.getAttribute('data-manage-tab');
        renderManageDocsWorkspace();
      });
    });

    on('manage-doc-search', 'input', debounce(renderAdminDocsList, 120));
    on('manage-doc-type-filter', 'change', renderAdminDocsList);
    on('manage-doc-target-filter', 'change', renderAdminDocsList);
    on('manage-doc-state-filter', 'change', renderManageDocsWorkspace);
    on('manage-doc-reset-btn', 'click', () => { resetManageDocFilters(); renderManageDocsWorkspace(); });

    on('manage-docs-grid', 'click', (e) => {
      const btn = e.target.closest('[data-admin-doc]');
      if (!btn) return;
      const act = btn.getAttribute('data-admin-doc');
      const id = btn.getAttribute('data-id');
      if (act === 'track') openDocTrackingDialog(id);
      else if (act === 'view') openViewerDialog(id);
      else if (act === 'edit') openDocEditorModal('edit', id);
      else if (act === 'delete') handleDeleteDocument(id);
    });

    // Staff Tracking Sub-view Events
    on('staff-track-search', 'input', debounce(renderStaffTrackingTable, 120));
    on('staff-track-dept-filter', 'change', renderStaffTrackingTable);
    on('staff-track-status-filter', 'change', renderStaffTrackingTable);
    on('staff-track-sort', 'change', renderStaffTrackingTable);
    on('staff-track-tbody', 'click', (e) => {
      const btn = e.target.closest('[data-open-person-track]');
      if (btn) openPersonTrackingDialog(btn.getAttribute('data-open-person-track'));
    });

    // --- Create / Edit Document Form Events ---
    on('doc-editor-form', 'submit', handleSaveDocumentSubmit);
    on('doc-form-start-date', 'change', () => {
      $('doc-form-start-date-display').value = formatDDMMYYYY($('doc-form-start-date').value);
      $('doc-form-start-date-display').setCustomValidity('');
      state.dateFieldErrors.start = '';
      updateDocFormDateHints();
    });
    on('doc-form-end-date', 'change', () => {
      $('doc-form-end-date-display').value = formatDDMMYYYY($('doc-form-end-date').value);
      $('doc-form-end-date-display').setCustomValidity('');
      state.dateFieldErrors.end = '';
      updateDocFormDateHints();
    });
    on('doc-form-start-date-display', 'input', (e) => handleDateDisplayInput(e, 'doc-form-start-date-display', 'doc-form-start-date', 'start'));
    on('doc-form-end-date-display', 'input', (e) => handleDateDisplayInput(e, 'doc-form-end-date-display', 'doc-form-end-date', 'end'));
    on('doc-form-start-date-display', 'blur', () => syncDateFieldFromDisplay('doc-form-start-date-display', 'doc-form-start-date', { required: true, fieldKey: 'start' }));
    on('doc-form-end-date-display', 'blur', () => syncDateFieldFromDisplay('doc-form-end-date-display', 'doc-form-end-date', { required: false, fieldKey: 'end' }));
    on('doc-start-picker-btn', 'click', () => openNativeDatePicker('doc-form-start-date'));
    on('doc-end-picker-btn', 'click', () => openNativeDatePicker('doc-form-end-date'));
    on('clear-end-date-btn', 'click', () => {
      $('doc-form-end-date').value = '';
      $('doc-form-end-date-display').value = '';
      $('doc-form-end-date-display').setCustomValidity('');
      state.dateFieldErrors.end = '';
      updateDocFormDateHints();
    });
    on('due-date-presets', 'click', (e) => {
      const btn = e.target.closest('[data-due-preset]');
      if (btn) applyDueDatePreset(btn.getAttribute('data-due-preset'));
    });

    const dropZone = $('file-drop-zone');
    const fileInput = $('doc-file-input');
    on(dropZone, 'click', () => fileInput.click());
    on(dropZone, 'keydown', (e) => {
      if (e.key === 'Enter' || e.key === ' ') {
        e.preventDefault();
        fileInput.click();
      }
    });
    on(fileInput, 'change', () => {
      if (fileInput.files && fileInput.files.length) addFilesToDraft(fileInput.files);
      fileInput.value = '';
    });
    on(dropZone, 'dragover', (e) => {
      e.preventDefault();
      dropZone.classList.add('border-brand-600', 'bg-brand-50');
    });
    on(dropZone, 'dragleave', () => dropZone.classList.remove('border-brand-600', 'bg-brand-50'));
    on(dropZone, 'drop', (e) => {
      e.preventDefault();
      dropZone.classList.remove('border-brand-600', 'bg-brand-50');
      if (e.dataTransfer && e.dataTransfer.files) addFilesToDraft(e.dataTransfer.files);
    });

    on('add-ext-link-btn', 'click', addExternalLinkToDraft);
    on('ext-link-url', 'keydown', (e) => {
      if (e.key === 'Enter' && !e.isComposing) {
        e.preventDefault();
        addExternalLinkToDraft();
      }
    });

    on('attachments-list', 'click', (e) => {
      const btn = e.target.closest('[data-remove-att]');
      if (!btn) return;
      const idx = Number(btn.getAttribute('data-remove-att'));
      state.draftAttachments.splice(idx, 1);
      renderDraftAttachments();
    });

    document.querySelectorAll('input[name="docTargetType"]').forEach(r => {
      r.addEventListener('change', () => {
        const spec = r.value === 'specific' && r.checked;
        $('specific-recipients-panel').classList.toggle('hidden', !spec);
        if (spec) renderRecipientSelector();
      });
    });

    on('recipient-search-input', 'input', debounce(renderRecipientUsersGrid, 120));
    on('recipient-select-all', 'click', () => {
      state.selectedRecipientIds = new Set(state.users.map(u => u.id));
      renderRecipientSelector();
    });
    on('recipient-clear-all', 'click', () => {
      state.selectedRecipientIds.clear();
      renderRecipientSelector();
    });
    on('recipient-users-grid', 'change', (e) => {
      const cb = e.target.closest('.recipient-cb');
      if (!cb) return;
      if (cb.checked) state.selectedRecipientIds.add(cb.value);
      else state.selectedRecipientIds.delete(cb.value);
      const label = cb.closest('label');
      if (label) {
        label.classList.toggle('bg-brand-50/70', cb.checked);
        label.classList.toggle('border-brand-300', cb.checked);
        label.classList.toggle('bg-white', !cb.checked);
        label.classList.toggle('border-slate-200', !cb.checked);
        label.classList.toggle('hover:bg-slate-50', !cb.checked);
      }
      updateRecipientSummaryAndChips();
    });
    on('recipient-dept-chips', 'click', (e) => {
      const chip = e.target.closest('[data-dept-chip]');
      if (!chip) return;
      const dept = chip.getAttribute('data-dept-chip');
      const ids = state.users.filter(u => u.department === dept).map(u => u.id);
      const allIn = ids.every(id => state.selectedRecipientIds.has(id));
      ids.forEach(id => (allIn ? state.selectedRecipientIds.delete(id) : state.selectedRecipientIds.add(id)));
      renderRecipientSelector();
    });

    // --- Per-Doc & Per-Person Tracking Dialog Events ---
    document.querySelectorAll('[data-doc-track-tab]').forEach(tab => {
      tab.addEventListener('click', () => {
        state.docTrackTab = tab.getAttribute('data-doc-track-tab');
        renderDocTrackingDialog();
      });
    });
    on('doc-track-search', 'input', debounce(renderDocTrackingDialog, 120));
    on('doc-track-dept-filter', 'change', renderDocTrackingDialog);
    on('copy-doc-unread-btn', 'click', copyDocUnreadList);
    on('export-single-doc-csv-btn', 'click', exportSingleDocCsv);

    document.querySelectorAll('[data-person-track-tab]').forEach(tab => {
      tab.addEventListener('click', () => {
        state.personTrackTab = tab.getAttribute('data-person-track-tab');
        renderPersonTrackingDialog();
      });
    });
    on('person-track-list', 'click', (e) => {
      const btn = e.target.closest('[data-open-doc]');
      if (btn) openViewerDialog(btn.getAttribute('data-open-doc'));
    });
    on('copy-person-reminder-btn', 'click', copyPersonUnreadReminder);

    // --- Super Admin User Management & GAS URL Connection Events ---
    on('recheck-gas-btn', 'click', async () => {
      const ok = await syncWithServer({ force: true });
      if (ok && state.serverApiVersion >= 4) {
        showToast('เชื่อมต่อ Google Apps Script v4.0 สำเร็จแล้ว!', 'success');
      } else {
        showToast('Web App URL ยังคงตอบกลับเป็นเวอร์ชันเก่า กรุณา Deploy เป็น New version ใน Manage deployments', 'warning', 6000);
      }
    });
    on('open-gas-url-settings-btn', 'click', () => {
      if (!isSuperAdmin()) return;
      switchWorkspaceMode('manage-users');
      const panel = $('gas-connection-panel');
      if (panel) {
        panel.open = true;
        panel.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    });
    on('save-gas-url-btn', 'click', async () => {
      if (!isSuperAdmin()) return;
      const input = $('gas-url-input');
      const url = (input ? input.value : '').trim();
      if (!/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) {
        showToast('กรุณาวาง Web App URL ที่ลงท้ายด้วย /exec ให้ถูกต้อง', 'warning');
        return;
      }
      const btn = $('save-gas-url-btn');
      btn.disabled = true;
      btn.textContent = 'กำลังทดสอบ...';
      try {
        const res = await apiPost('getAppData', {}, { url });
        if (res && res.status === 'success' && Number(res.version || 0) >= 4) {
          localStorage.setItem(CONFIG.STORAGE_GAS_URL, url);
          await syncWithServer({ force: true });
          showToast('เชื่อมต่อ Apps Script v4.0 สำเร็จและบันทึก URL แล้ว!', 'success');
        } else if (res && res.status === 'success') {
          showToast('URL นี้เชื่อมต่อได้ แต่ยังเป็นสคริปต์เวอร์ชันเก่า (ยังไม่พบ Action v4.0)', 'warning', 6000);
        } else {
          showToast('URL ตอบกลับไม่ถูกต้อง กรุณาตรวจสอบสิทธิ์ Web App (Anyone)', 'error');
        }
      } catch (err) {
        showToast(`ไม่สามารถเชื่อมต่อ URL นี้ได้: ${err.message}`, 'error');
      } finally {
        btn.disabled = false;
        btn.textContent = 'ทดสอบและบันทึก URL';
      }
    });
    on('reset-gas-url-btn', 'click', async () => {
      localStorage.removeItem(CONFIG.STORAGE_GAS_URL);
      const input = $('gas-url-input');
      if (input) input.value = CONFIG.GAS_API_URL;
      await syncWithServer({ force: true });
      showToast('คืนค่า Web App URL เริ่มต้นเรียบร้อยแล้ว', 'info');
    });

    on('open-add-user-btn', 'click', () => openUserEditorDialog('add'));
    on('user-editor-form', 'submit', handleSaveUserSubmit);
    on('user-mgmt-search', 'input', debounce(renderManageUsersWorkspace, 120));
    on('user-mgmt-dept-filter', 'change', renderManageUsersWorkspace);
    on('user-mgmt-role-filter', 'change', renderManageUsersWorkspace);

    on('admin-roster-panel', 'click', (e) => {
      const btn = e.target.closest('[data-quick-demote]');
      if (btn) changeUserRole(btn.getAttribute('data-quick-demote'), 'user');
    });

    on('users-mgmt-tbody', 'change', (e) => {
      const sel = e.target.closest('[data-role-select]');
      if (sel) changeUserRole(sel.getAttribute('data-role-select'), sel.value);
    });

    on('users-mgmt-tbody', 'click', (e) => {
      const btn = e.target.closest('[data-user-cmd]');
      if (!btn || btn.disabled) return;
      const cmd = btn.getAttribute('data-user-cmd');
      const id = btn.getAttribute('data-id');
      if (cmd === 'edit') openUserEditorDialog('edit', id);
      if (cmd === 'delete') handleDeleteUser(id);
    });

    // --- Confirm Dialog Buttons ---
    on('confirm-accept-btn', 'click', () => {
      const resolve = state.confirmResolver;
      state.confirmResolver = null;
      closeDialog('dialog-confirm', { force: true });
      if (resolve) resolve(true);
    });
    on('confirm-cancel-btn', 'click', () => closeDialog('dialog-confirm', { force: true }));

    // --- Lifecycle & Online Sync ---
    window.addEventListener('online', () => {
      showToast('กลับมาออนไลน์แล้ว กำลังซิงค์ข้อมูล...', 'info', 2500);
      syncWithServer({ force: true });
    });
    window.addEventListener('offline', () => updateSyncUi('error', 'ไม่มีอินเทอร์เน็ต'));
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'visible') syncWithServer();
    });
    window.addEventListener('beforeunload', (e) => {
      if (state.busyDialogs.size > 0) {
        e.preventDefault();
        e.returnValue = '';
      }
    });
  };

  const init = () => {
    setFontScale(localStorage.getItem(CONFIG.STORAGE_FONT) || 'md');
    loadInitialState();
    setupDialogs();
    bindEvents();
    renderShell();
    syncWithServer({ force: true });

    setInterval(() => {
      if (document.visibilityState === 'visible') {
        syncWithServer();
      }
    }, CONFIG.SYNC_INTERVAL_MS);
  };

  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
  } else {
    init();
  }
})();
