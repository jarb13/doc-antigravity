/**
 * ============================================================================
 * ระบบเวียนเอกสารอิเล็กทรอนิกส์ HQD (Google Apps Script Backend v4.0)
 * ฐานข้อมูล: Google Sheets + Google Drive 100% (ไม่ต้องพึ่งพา Supabase)
 * ----------------------------------------------------------------------------
 * คุณสมบัติหลักในเวอร์ชัน 4.0:
 *  1. โครงสร้างตาราง Users (6 คอลัมน์) และ Documents (14 คอลัมน์) ชัดเจน ไม่ทับซ้อน
 *  2. บังคับฟอร์แมต Plain Text (@) สำหรับรหัสพนักงาน (020482, 000826) และวันที่เสมอ
 *  3. ใช้ LockService ป้องกันข้อมูลชนกันเวลากดรับทราบหรืออัปโหลดพร้อมกันหลายคน
 *  4. แยกการอัปโหลดไฟล์ (uploadFile) ออกจากคำสั่งบันทึกเอกสาร (saveDocument)
 *     รองรับแนบหลายไฟล์ + ลิงก์ภายนอก + แก้ไขเอกสารเดิมโดยประวัติคนอ่านไม่หาย
 *  5. ระบบป้องกันเอกสารซ้ำ (Idempotency ด้วย clientRef) และรันเลขเอกสารไม่ซ้ำแม้ลบแถว
 *  6. ระบบสิทธิ์ 3 ระดับ: superadmin (จัดการผู้ใช้+หนังสือ), admin (จัดการหนังสือ), user (ผู้รับ)
 * ============================================================================
 */

const SPREADSHEET_ID = '167gvGXW7EeK4fdKJED1TKhqRiMJmFkte5-sH3Ybigk8';
const DRIVE_FOLDER_ID = '1kb08cT4u-vMIEA0de7eFcowlI-wiPqNE';
const BOOTSTRAP_SUPERADMIN_ID = '020482'; // นาย ธนพล จันทรพร
const API_VERSION = 4;

const USER_HEADERS = [
  'StaffID',
  'Name',
  'Department',
  'Role',
  'Email',
  'UpdatedAt'
];

const DOC_HEADERS = [
  'DocID',           // Col 1 (A)
  'Title',           // Col 2 (B)
  'DocType',         // Col 3 (C)
  'Priority',        // Col 4 (D)
  'Summary',         // Col 5 (E)
  'StartDate',       // Col 6 (F)
  'EndDate',         // Col 7 (G)
  'TargetType',      // Col 8 (H)
  'TargetUsers',     // Col 9 (I)
  'AttachmentsJSON', // Col 10 (J)
  'AckUsers',        // Col 11 (K)
  'AckDetailsJSON',  // Col 12 (L)
  'CreatedBy',       // Col 13 (M)
  'CreatedAt'        // Col 14 (N)
];

const CONFIG_HEADERS = ['Key', 'Value', 'UpdatedAt'];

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

/**
 * ฟังก์ชันสำหรับทดสอบและขออนุมัติสิทธิ์การเขียนไฟล์ลง Google Drive (Run 1 ครั้งใน Apps Script)
 * ทำการทดสอบสร้างไฟล์จริง, ตั้งค่าการแชร์, และย้ายไฟล์ทดสอบลงถังขยะทันที
 */
function authorizeAndTestDrive() {
  const folder = getWritableDriveFolder_();
  const testBlob = Utilities.newBlob('HQD Drive Permission Test OK', 'text/plain', '_hqd_drive_test.txt');
  let file;
  try {
    file = folder.createFile(testBlob);
  } catch (err) {
    const fallback = getOrCreateFallbackFolder_();
    file = fallback.createFile(testBlob);
  }
  applyFileSharingSafe_(file);
  file.setTrashed(true);
  Logger.log('ทดสอบสิทธิ์เขียนไฟล์ Google Drive สำเร็จ! โฟลเดอร์: ' + file.getParents().next().getName());
}

/**
 * ฟังก์ชันสำหรับกด "เรียกใช้ (Run)" ครั้งแรกในหน้า Apps Script Editor
 * ทำหน้าที่:
 *  1. ขออนุมัติสิทธิ์เข้าถึง Google Sheets และ Google Drive (OAuth)
 *  2. จัดโครงสร้างชีต Users, Documents, Config ให้ได้มาตรฐาน v4.0 (ไม่ล้างข้อมูลที่มีอยู่แล้ว)
 *  3. คงรายชื่อบุคลากรทั้ง 26 ท่าน (หรือข้อมูลผู้ใช้เดิม) พร้อมตั้งสิทธิ์ Super Admin ให้ 020482
 */
function setupSystem() {
  const folder = getWritableDriveFolder_();
  Logger.log('เชื่อมต่อโฟลเดอร์ Google Drive สำเร็จ: ' + folder.getName());

  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  Logger.log('เชื่อมต่อไฟล์ Google Sheet สำเร็จ: ' + ss.getName());

  // 1. จัดเตรียมชีต Users (รักษารายชื่อบุคลากรเดิม หรือใช้รายชื่อตั้งต้น 26 คน)
  let userSheet = ss.getSheetByName('Users');
  let existingUsers = [];
  if (userSheet && userSheet.getLastRow() > 1) {
    existingUsers = readUsersFromSheet_(userSheet);
  }
  const finalUsers = existingUsers.length > 0 ? existingUsers : DEFAULT_USERS_SEED.slice();

  // รับประกันว่ามี Super Admin อย่างน้อย 1 คน (020482)
  let hasSuperAdmin = finalUsers.some(function(u) { return u.role === 'superadmin'; });
  if (!hasSuperAdmin) {
    for (let i = 0; i < finalUsers.length; i++) {
      if (normId_(finalUsers[i].id) === normId_(BOOTSTRAP_SUPERADMIN_ID)) {
        finalUsers[i].role = 'superadmin';
        hasSuperAdmin = true;
        break;
      }
    }
    if (!hasSuperAdmin && finalUsers.length > 0) {
      finalUsers[0].role = 'superadmin';
    }
  }

  if (!userSheet) userSheet = ss.insertSheet('Users');
  userSheet.clear();
  userSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
  userSheet.setFrozenRows(1);

  if (finalUsers.length > 0) {
    const nowIso = new Date().toISOString();
    userSheet.getRange(2, 1, finalUsers.length, 1).setNumberFormat('@');
    const uRows = finalUsers.map(function(u) {
      return [
        padStaffId_(u.id),
        String(u.name || '').trim(),
        String(u.department || '').trim(),
        normalizeRole_(u.role),
        String(u.email || '').trim(),
        nowIso
      ];
    });
    userSheet.getRange(2, 1, uRows.length, USER_HEADERS.length).setValues(uRows);
  }

  // 2. จัดเตรียมชีต Documents (ไม่ล้างทับถ้าเป็นโครงสร้าง v4.0 แล้ว)
  let docSheet = ss.getSheetByName('Documents');
  if (!docSheet) docSheet = ss.insertSheet('Documents');
  const isV4DocSheet = docSheet.getLastRow() >= 1 &&
    docSheet.getLastColumn() >= 10 &&
    String(docSheet.getRange(1, 10).getValue() || '').trim() === 'AttachmentsJSON';
  if (!isV4DocSheet) {
    docSheet.clear();
    docSheet.getRange(1, 1, 1, DOC_HEADERS.length).setValues([DOC_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
    docSheet.setFrozenRows(1);
    docSheet.getRange('A:A').setNumberFormat('@');
    docSheet.getRange('F:G').setNumberFormat('@');
    docSheet.getRange('I:I').setNumberFormat('@');
    docSheet.getRange('K:K').setNumberFormat('@');
  }

  // 3. จัดเตรียมชีต Config (เพิ่มเฉพาะคีย์ที่ยังไม่มี ไม่เขียนทับค่าเดิม)
  let configSheet = ss.getSheetByName('Config');
  if (!configSheet) configSheet = ss.insertSheet('Config');
  if (configSheet.getLastRow() === 0 || String(configSheet.getRange(1, 1).getValue() || '').trim() !== 'Key') {
    configSheet.clear();
    configSheet.getRange(1, 1, 1, CONFIG_HEADERS.length).setValues([CONFIG_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
    configSheet.setFrozenRows(1);
  }
  const existingCfg = readConfigMap_(configSheet);
  if (!existingCfg.documentSortOrder) {
    setConfigValue_(configSheet, 'documentSortOrder', 'date-desc');
  }
  if (!existingCfg.lastDocSeq) {
    setConfigValue_(configSheet, 'lastDocSeq', '0');
  }
  SpreadsheetApp.flush();

  // ทดสอบสิทธิ์เขียนไฟล์ลง Google Drive ทันทีเพื่อให้ OAuth ขอสิทธิ์ครบทุก Scope
  authorizeAndTestDrive();

  Logger.log('ตั้งค่าระบบ HQD v4.0 เสร็จสมบูรณ์! บุคลากรทั้งหมด ' + finalUsers.length + ' คน');
}

/** ฟังก์ชันสำรองชื่อเดิมเผื่อผู้ใช้คุ้นเคย */
function authorizeDrive() {
  authorizeAndTestDrive();
}

function getOrCreateFallbackFolder_() {
  const root = DriveApp.getRootFolder();
  const iter = root.getFoldersByName('HQD_Circular_Documents');
  while (iter.hasNext()) {
    const f = iter.next();
    if (!f.isTrashed()) return f;
  }
  return root.createFolder('HQD_Circular_Documents');
}

function getWritableDriveFolder_() {
  try {
    const folder = DriveApp.getFolderById(DRIVE_FOLDER_ID);
    if (folder && !folder.isTrashed()) return folder;
  } catch (err) {
    Logger.log('Cannot access DRIVE_FOLDER_ID, using fallback folder: ' + err.toString());
  }
  return getOrCreateFallbackFolder_();
}

function applyFileSharingSafe_(file) {
  try {
    file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW);
    return;
  } catch (e1) {
    Logger.log('ANYONE_WITH_LINK sharing skipped: ' + e1.toString());
  }
  try {
    file.setSharing(DriveApp.Access.DOMAIN_WITH_LINK, DriveApp.Permission.VIEW);
  } catch (e2) {
    Logger.log('DOMAIN_WITH_LINK sharing skipped: ' + e2.toString());
  }
}

/* ============================================================================
   HTTP ENTRY POINTS (GET & POST)
   ============================================================================ */

function doGet(e) {
  try {
    const action = (e && e.parameter && e.parameter.action) ? String(e.parameter.action) : 'ping';
    if (action === 'getAppData') {
      return jsonResponse_(handleGetAppData_());
    }
    return jsonResponse_({
      status: 'success',
      version: API_VERSION,
      message: 'HQD Document Circulation API v4.0 is running'
    });
  } catch (err) {
    return jsonResponse_({ status: 'error', version: API_VERSION, message: String(err) });
  }
}

function doPost(e) {
  try {
    const raw = (e && e.postData && e.postData.contents) ? e.postData.contents : '{}';
    const payload = JSON.parse(raw);
    const action = String(payload.action || '').trim();
    const actorId = String(payload.actorId || '').trim();

    if (action === 'getAppData') {
      return jsonResponse_(handleGetAppData_());
    }

    if (action === 'uploadFile') {
      return jsonResponse_(handleUploadFile_(payload, actorId));
    }

    if (action === 'findUploadedFile') {
      return jsonResponse_(handleFindUploadedFile_(payload, actorId));
    }

    if (action === 'saveDocument' || action === 'addDocument') {
      return withLock_(function() {
        return jsonResponse_(handleSaveDocument_(payload, actorId));
      });
    }

    if (action === 'deleteDocument') {
      return withLock_(function() {
        return jsonResponse_(handleDeleteDocument_(payload, actorId));
      });
    }

    if (action === 'acknowledge') {
      return withLock_(function() {
        return jsonResponse_(handleAcknowledge_(payload));
      });
    }

    if (action === 'saveUser' || action === 'addUser' || action === 'updateUser') {
      return withLock_(function() {
        return jsonResponse_(handleSaveUser_(payload, actorId));
      });
    }

    if (action === 'updateUserRole') {
      return withLock_(function() {
        return jsonResponse_(handleUpdateUserRole_(payload, actorId));
      });
    }

    if (action === 'deleteUser') {
      return withLock_(function() {
        return jsonResponse_(handleDeleteUser_(payload, actorId));
      });
    }

    if (action === 'updateSystemConfig') {
      return withLock_(function() {
        return jsonResponse_(handleUpdateConfig_(payload, actorId));
      });
    }

    return jsonResponse_({
      status: 'error',
      version: API_VERSION,
      message: 'ไม่พบคำสั่ง Action: ' + action
    });
  } catch (err) {
    return jsonResponse_({
      status: 'error',
      version: API_VERSION,
      message: err && err.message ? err.message : String(err)
    });
  }
}

/* ============================================================================
   ACTION HANDLERS
   ============================================================================ */

function handleGetAppData_() {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);

  const userSheet = ss.getSheetByName('Users');
  const docSheet = ss.getSheetByName('Documents');
  const configSheet = ss.getSheetByName('Config');

  const users = readUsersFromSheet_(userSheet);
  const docs = readDocsFromSheet_(docSheet, users);
  const config = readConfigMap_(configSheet);

  return {
    status: 'success',
    version: API_VERSION,
    data: {
      users: users,
      docs: docs,
      config: {
        documentSortOrder: config.documentSortOrder || 'date-desc'
      }
    }
  };
}

function handleUploadFile_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const users = readUsersFromSheet_(ss.getSheetByName('Users'));
  requireRole_(users, actorId, ['admin', 'superadmin']);

  const data = payload.data || payload;
  const base64Raw = String(data.fileBase64 || '');
  if (!base64Raw) {
    return { status: 'error', message: 'ไม่พบข้อมูลไฟล์สำหรับอัปโหลด' };
  }

  try {
    const matches = base64Raw.match(/^data:(.*?);base64,(.*)$/);
    const mimeType = matches ? matches[1] : String(data.fileMime || 'application/pdf');
    const cleanBase64 = matches ? matches[2] : base64Raw;
    const fileName = String(data.fileName || 'document.pdf').trim();

    const decoded = Utilities.base64Decode(cleanBase64);
    const blob = Utilities.newBlob(decoded, mimeType, fileName);

    const folder = getWritableDriveFolder_();
    let file;
    try {
      file = folder.createFile(blob);
    } catch (createErr) {
      const fallback = getOrCreateFallbackFolder_();
      file = fallback.createFile(blob);
    }
    applyFileSharingSafe_(file);
    if (data.uploadTag) {
      try {
        file.setDescription('hqd_upload:' + String(data.uploadTag).trim());
      } catch (descErr) {
        Logger.log('setDescription warning: ' + descErr.toString());
      }
    }

    return {
      status: 'success',
      version: API_VERSION,
      attachment: {
        id: 'att_' + file.getId(),
        name: fileName,
        url: file.getUrl(),
        driveFileId: file.getId(),
        mimeType: mimeType,
        size: Number(data.fileSize || decoded.length || 0),
        kind: 'drive'
      }
    };
  } catch (driveErr) {
    return {
      status: 'error',
      code: 'DRIVE_UPLOAD_ERROR',
      message: 'อัปโหลดไฟล์เข้า Google Drive ไม่สำเร็จ — กรุณากด Run ฟังก์ชัน "authorizeAndTestDrive" ใน Apps Script และตรวจว่าช่อง Execute as ตั้งเป็น "Me" แล้วจึง Deploy เป็น New version (' + driveErr.toString() + ')'
    };
  }
}

function handleFindUploadedFile_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const users = readUsersFromSheet_(ss.getSheetByName('Users'));
  requireRole_(users, actorId, ['admin', 'superadmin']);

  const fileName = String(payload.fileName || '').trim();
  const uploadTag = String(payload.uploadTag || '').trim();
  if (!fileName || !uploadTag) {
    return { status: 'not_found', version: API_VERSION };
  }

  const folder = getWritableDriveFolder_();
  const files = folder.getFilesByName(fileName);
  const expectedDesc = 'hqd_upload:' + uploadTag;

  while (files.hasNext()) {
    const f = files.next();
    if (f.isTrashed()) continue;
    if (String(f.getDescription() || '') === expectedDesc) {
      applyFileSharingSafe_(f);
      return {
        status: 'success',
        version: API_VERSION,
        attachment: {
          id: 'att_' + f.getId(),
          name: f.getName(),
          url: f.getUrl(),
          driveFileId: f.getId(),
          mimeType: f.getMimeType(),
          size: f.getSize(),
          kind: 'drive'
        }
      };
    }
  }

  return { status: 'not_found', version: API_VERSION };
}

function handleSaveDocument_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);

  const userSheet = ss.getSheetByName('Users');
  const docSheet = ss.getSheetByName('Documents');
  const configSheet = ss.getSheetByName('Config');
  const users = readUsersFromSheet_(userSheet);
  const actor = requireRole_(users, actorId, ['admin', 'superadmin']);

  const data = payload.data || {};
  const isEdit = String(data.mode || 'create') === 'edit' && Boolean(data.id);
  const clientRef = String(data.clientRef || '').trim();

  const title = String(data.title || '').trim();
  if (!title) return { status: 'error', message: 'กรุณาระบุชื่อเรื่องเอกสาร' };

  const docType = String(data.docType || 'หนังสือเวียน').trim();
  const priority = normalizePriority_(data.priority || data.urgencyLevel);
  const summary = String(data.summary || '').trim();
  const startDate = formatDateYMD_(data.startDate) || Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd');
  const endDate = formatDateYMD_(data.endDate); // อนุญาตให้เว้นว่าง "" ได้
  const targetType = String(data.targetType || 'all').toLowerCase() === 'specific' ? 'specific' : 'all';

  let targetUserIds = [];
  if (targetType === 'specific') {
    const rawTargets = Array.isArray(data.targetUsers) ? data.targetUsers : String(data.targetAudience || '').split(',');
    targetUserIds = canonicalizeIdList_(rawTargets, users);
    if (targetUserIds.length === 0) {
      return { status: 'error', message: 'กรุณาเลือกผู้รับเอกสารอย่างน้อย 1 คน' };
    }
  }

  // รองรับทั้งรูปแบบใหม่ (attachments array) และรูปแบบเก่า (fileBase64 เดี่ยว)
  let attachments = Array.isArray(data.attachments) ? data.attachments.slice() : [];
  if (attachments.length === 0 && data.fileBase64) {
    const upRes = handleUploadFile_({ data: data }, actorId);
    if (upRes.status !== 'success') return upRes;
    attachments.push(upRes.attachment);
  }

  attachments = attachments
    .filter(function(a) { return a && a.url; })
    .map(function(a, idx) {
      return {
        id: String(a.id || ('att_' + Date.now() + '_' + idx)),
        name: String(a.name || 'เอกสารแนบ ' + (idx + 1)).trim(),
        url: String(a.url || '').trim(),
        driveFileId: String(a.driveFileId || extractDriveId_(a.url) || ''),
        mimeType: String(a.mimeType || ''),
        size: Number(a.size || 0),
        kind: a.kind === 'link' ? 'link' : (a.driveFileId || /drive\.google\.com\/file/.test(String(a.url)) ? 'drive' : 'link')
      };
    });

  if (attachments.length === 0) {
    return { status: 'error', message: 'กรุณาแนบไฟล์หรือลิงก์เอกสารอย่างน้อย 1 รายการ' };
  }

  const allDocsRows = docSheet.getLastRow() > 1
    ? docSheet.getRange(2, 1, docSheet.getLastRow() - 1, DOC_HEADERS.length).getValues()
    : [];

  // ป้องกันการสร้างซ้ำกรณีเบราว์เซอร์ส่งซ้ำเพราะ Redirect Timeout (Idempotency)
  if (!isEdit && clientRef) {
    for (let i = 0; i < allDocsRows.length; i++) {
      const metaCheck = safeJsonParse_(allDocsRows[i][9], []);
      if (allDocsRows[i][0] && String(allDocsRows[i][0]).trim() === clientRef) {
        const existingDocs = readDocsFromSheet_(docSheet, users);
        const matched = existingDocs.filter(function(d) { return d.id === clientRef; })[0];
        return { status: 'success', version: API_VERSION, docId: clientRef, doc: matched };
      }
      if (Array.isArray(metaCheck) && metaCheck.some(function(m) { return m && m.clientRef === clientRef; })) {
        const foundId = String(allDocsRows[i][0]).trim();
        const existingDocs = readDocsFromSheet_(docSheet, users);
        const matched = existingDocs.filter(function(d) { return d.id === foundId; })[0];
        return { status: 'success', version: API_VERSION, docId: foundId, doc: matched };
      }
    }
  }

  if (clientRef && attachments.length > 0 && !isEdit) {
    attachments[0].clientRef = clientRef;
  }

  const targetCellText = targetType === 'all' ? 'ALL' : targetUserIds.join(',');

  if (isEdit) {
    const targetDocId = String(data.id).trim();
    for (let i = 0; i < allDocsRows.length; i++) {
      if (String(allDocsRows[i][0]).trim() === targetDocId) {
        const rowNum = i + 2;
        const prevAttachments = safeJsonParse_(allDocsRows[i][9], []);
        const newDriveIds = attachments.map(function(a) { return a.driveFileId; }).filter(Boolean);

        // ย้ายไฟล์ Drive เดิมที่ถูกผู้ดูแลลบออกจากการแก้ไขลงถังขยะ
        if (Array.isArray(prevAttachments)) {
          prevAttachments.forEach(function(oldAtt) {
            if (oldAtt && oldAtt.kind === 'drive' && oldAtt.driveFileId && newDriveIds.indexOf(oldAtt.driveFileId) === -1) {
              trashDriveFileSafe_(oldAtt.driveFileId);
            }
          });
        }

        // รักษา AckUsers (Col 11) และ AckDetailsJSON (Col 12) ของเดิมไว้ 100%
        const keepAckUsers = String(allDocsRows[i][10] || '');
        const keepAckDetails = String(allDocsRows[i][11] || '{}');
        const keepCreatedBy = String(allDocsRows[i][12] || (actor.id + ' (' + actor.name + ')'));
        const keepCreatedAt = String(allDocsRows[i][13] || new Date().toISOString());

        const rowRange = docSheet.getRange(rowNum, 1, 1, DOC_HEADERS.length);
        docSheet.getRange(rowNum, 1).setNumberFormat('@');
        docSheet.getRange(rowNum, 6, 1, 2).setNumberFormat('@');
        docSheet.getRange(rowNum, 9).setNumberFormat('@');
        docSheet.getRange(rowNum, 11).setNumberFormat('@');

        rowRange.setValues([[
          targetDocId,
          title,
          docType,
          priority,
          summary,
          startDate,
          endDate,
          targetType,
          targetCellText,
          JSON.stringify(attachments),
          keepAckUsers,
          keepAckDetails,
          keepCreatedBy,
          keepCreatedAt
        ]]);
        SpreadsheetApp.flush();

        const updatedDocs = readDocsFromSheet_(docSheet, users);
        const updatedDoc = updatedDocs.filter(function(d) { return d.id === targetDocId; })[0];
        return {
          status: 'success',
          version: API_VERSION,
          message: 'แก้ไขข้อมูลเอกสารเรียบร้อยแล้ว',
          docId: targetDocId,
          doc: updatedDoc
        };
      }
    }
    return { status: 'error', message: 'ไม่พบเอกสารที่ต้องการแก้ไข (' + targetDocId + ')' };
  }

  // สร้างเอกสารใหม่: รันเลขลำดับจาก Config เพื่อไม่ให้ซ้ำแม้มีการลบแถว
  const nextSeq = incrementDocSeq_(configSheet, allDocsRows);
  const year = new Date().getFullYear();
  const docId = 'DOC-' + year + '-' + String(nextSeq).padStart(3, '0');
  const nowIso = new Date().toISOString();
  const createdByText = actor.id + ' (' + actor.name + ')';

  const newRowNum = docSheet.getLastRow() + 1;
  docSheet.getRange(newRowNum, 1).setNumberFormat('@');
  docSheet.getRange(newRowNum, 6, 1, 2).setNumberFormat('@');
  docSheet.getRange(newRowNum, 9).setNumberFormat('@');
  docSheet.getRange(newRowNum, 11).setNumberFormat('@');

  docSheet.getRange(newRowNum, 1, 1, DOC_HEADERS.length).setValues([[
    docId,
    title,
    docType,
    priority,
    summary,
    startDate,
    endDate,
    targetType,
    targetCellText,
    JSON.stringify(attachments),
    '',
    '{}',
    createdByText,
    nowIso
  ]]);
  SpreadsheetApp.flush();

  const createdDocs = readDocsFromSheet_(docSheet, users);
  const createdDoc = createdDocs.filter(function(d) { return d.id === docId; })[0];

  return {
    status: 'success',
    version: API_VERSION,
    message: 'สร้างและเวียนเอกสารสำเร็จ',
    docId: docId,
    fileUrl: attachments[0] ? attachments[0].url : '',
    doc: createdDoc
  };
}

function handleDeleteDocument_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const users = readUsersFromSheet_(ss.getSheetByName('Users'));
  requireRole_(users, actorId, ['admin', 'superadmin']);

  const docId = String(payload.docId || '').trim();
  if (!docId) return { status: 'error', message: 'ไม่พบรหัสเอกสาร' };

  const docSheet = ss.getSheetByName('Documents');
  if (docSheet.getLastRow() < 2) {
    return { status: 'error', message: 'ไม่พบเอกสารในระบบ' };
  }

  const rows = docSheet.getRange(2, 1, docSheet.getLastRow() - 1, DOC_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === docId) {
      const attachments = safeJsonParse_(rows[i][9], []);
      if (Array.isArray(attachments)) {
        attachments.forEach(function(att) {
          if (att && att.kind === 'drive') {
            const fid = att.driveFileId || extractDriveId_(att.url);
            if (fid) trashDriveFileSafe_(fid);
          }
        });
      }
      // รองรับกรณีแถวเก่าเก็บลิงก์ไว้ในชื่อเรื่อง
      const legacyId = extractDriveId_(String(rows[i][1] || '') + ' ' + String(rows[i][2] || ''));
      if (legacyId) trashDriveFileSafe_(legacyId);

      docSheet.deleteRow(i + 2);
      SpreadsheetApp.flush();
      return {
        status: 'success',
        version: API_VERSION,
        message: 'ลบเอกสารออกจากระบบเรียบร้อยแล้ว',
        docId: docId
      };
    }
  }
  return { status: 'error', message: 'ไม่พบรหัสเอกสาร ' + docId };
}

function handleAcknowledge_(payload) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);

  const users = readUsersFromSheet_(ss.getSheetByName('Users'));
  const docSheet = ss.getSheetByName('Documents');

  const docId = String(payload.docId || '').trim();
  const rawUserId = String(payload.userId || payload.actorId || '').trim();
  if (!docId || !rawUserId) {
    return { status: 'error', message: 'ข้อมูลรหัสเอกสารหรือรหัสพนักงานไม่ครบถ้วน' };
  }

  const matchedUser = findUserById_(users, rawUserId);
  const canonicalUserId = matchedUser ? matchedUser.id : padStaffId_(rawUserId);
  const ackAt = String(payload.ackAt || '').trim() ||
    Utilities.formatDate(new Date(), 'Asia/Bangkok', 'yyyy-MM-dd HH:mm:ss');

  if (docSheet.getLastRow() < 2) {
    return { status: 'error', message: 'ไม่พบรหัสเอกสาร' };
  }

  const rows = docSheet.getRange(2, 1, docSheet.getLastRow() - 1, DOC_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (String(rows[i][0]).trim() === docId) {
      const rowNum = i + 2;
      const currentAckList = canonicalizeIdList_(String(rows[i][10] || '').split(','), users);
      const currentDetails = safeJsonParse_(rows[i][11], {});

      const alreadyIn = currentAckList.some(function(id) { return normId_(id) === normId_(canonicalUserId); });
      if (!alreadyIn) {
        currentAckList.push(canonicalUserId);
      }
      if (!currentDetails[canonicalUserId]) {
        currentDetails[canonicalUserId] = ackAt;
      }

      // เขียนลงคอลัมน์ 11 (AckUsers) และ 12 (AckDetailsJSON) แบบระบุตำแหน่งชัดเจน 100%
      docSheet.getRange(rowNum, 11).setNumberFormat('@').setValue(currentAckList.join(','));
      docSheet.getRange(rowNum, 12).setValue(JSON.stringify(currentDetails));
      SpreadsheetApp.flush();

      return {
        status: 'success',
        version: API_VERSION,
        message: 'บันทึกการอ่านและรับทราบเรียบร้อยแล้ว',
        docId: docId,
        userId: canonicalUserId,
        ackAt: currentDetails[canonicalUserId],
        acknowledgedUsers: currentAckList,
        acknowledgedDetails: currentDetails
      };
    }
  }

  return { status: 'error', message: 'ไม่พบรหัสเอกสาร ' + docId };
}

function handleSaveUser_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const userSheet = ss.getSheetByName('Users');
  const users = readUsersFromSheet_(userSheet);

  // เฉพาะ Super Admin เท่านั้นที่จัดการรายชื่อผู้ใช้ได้
  requireRole_(users, actorId, ['superadmin']);

  const data = payload.data || {};
  const mode = String(payload.mode || data.mode || (payload.action === 'addUser' ? 'add' : 'edit'));
  const rawId = String(data.id || '').trim();
  const name = String(data.name || '').trim();
  const department = String(data.department || '').trim();
  const email = String(data.email || '').trim();
  const role = normalizeRole_(data.role);

  if (!rawId || !name || !department) {
    return { status: 'error', message: 'กรุณากรอกรหัสพนักงาน ชื่อ-นามสกุล และกลุ่มงานให้ครบถ้วน' };
  }

  const staffId = padStaffId_(rawId);
  const nowIso = new Date().toISOString();

  if (mode === 'add') {
    if (findUserById_(users, staffId)) {
      return { status: 'error', message: 'รหัสพนักงาน ' + staffId + ' มีอยู่ในระบบแล้ว' };
    }
    const newRow = userSheet.getLastRow() + 1;
    userSheet.getRange(newRow, 1).setNumberFormat('@');
    userSheet.getRange(newRow, 1, 1, USER_HEADERS.length).setValues([[
      staffId, name, department, role, email, nowIso
    ]]);
    SpreadsheetApp.flush();
    return {
      status: 'success',
      version: API_VERSION,
      message: 'เพิ่มบุคลากรเรียบร้อยแล้ว',
      user: { id: staffId, name: name, department: department, role: role, email: email }
    };
  }

  // Edit existing user
  const target = findUserById_(users, staffId);
  if (!target) return { status: 'error', message: 'ไม่พบรหัสพนักงาน ' + staffId };

  if (target.role === 'superadmin' && role !== 'superadmin') {
    const superCount = users.filter(function(u) { return u.role === 'superadmin'; }).length;
    if (superCount <= 1) {
      return { status: 'error', message: 'ระบบต้องมี Super Admin อย่างน้อย 1 คน ไม่สามารถลดสิทธิ์ได้' };
    }
  }

  const rows = userSheet.getRange(2, 1, userSheet.getLastRow() - 1, USER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (normId_(rows[i][0]) === normId_(staffId)) {
      const rowNum = i + 2;
      userSheet.getRange(rowNum, 1).setNumberFormat('@');
      userSheet.getRange(rowNum, 1, 1, USER_HEADERS.length).setValues([[
        target.id, name, department, role, email, nowIso
      ]]);
      SpreadsheetApp.flush();
      return {
        status: 'success',
        version: API_VERSION,
        message: 'อัปเดตข้อมูลบุคลากรเรียบร้อยแล้ว',
        user: { id: target.id, name: name, department: department, role: role, email: email }
      };
    }
  }

  return { status: 'error', message: 'ไม่พบรหัสพนักงานในตาราง' };
}

function handleUpdateUserRole_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const userSheet = ss.getSheetByName('Users');
  const users = readUsersFromSheet_(userSheet);

  // เฉพาะ Super Admin เท่านั้นที่ตั้ง/ยกเลิกสถานะ Admin ได้
  requireRole_(users, actorId, ['superadmin']);

  const targetId = String(payload.userId || '').trim();
  const newRole = normalizeRole_(payload.role);
  const target = findUserById_(users, targetId);
  if (!target) return { status: 'error', message: 'ไม่พบรหัสพนักงาน' };

  if (target.role === 'superadmin' && newRole !== 'superadmin') {
    const superCount = users.filter(function(u) { return u.role === 'superadmin'; }).length;
    if (superCount <= 1) {
      return { status: 'error', message: 'ระบบต้องมี Super Admin อย่างน้อย 1 คน' };
    }
  }

  const rows = userSheet.getRange(2, 1, userSheet.getLastRow() - 1, USER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (normId_(rows[i][0]) === normId_(targetId)) {
      const rowNum = i + 2;
      userSheet.getRange(rowNum, 4).setValue(newRole);
      userSheet.getRange(rowNum, 6).setValue(new Date().toISOString());
      SpreadsheetApp.flush();
      return {
        status: 'success',
        version: API_VERSION,
        message: 'อัปเดตสิทธิ์เรียบร้อยแล้ว',
        userId: target.id,
        role: newRole
      };
    }
  }

  return { status: 'error', message: 'ไม่พบข้อมูลบุคลากร' };
}

function handleDeleteUser_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const userSheet = ss.getSheetByName('Users');
  const users = readUsersFromSheet_(userSheet);

  requireRole_(users, actorId, ['superadmin']);

  const targetId = String(payload.userId || '').trim();
  if (normId_(targetId) === normId_(actorId)) {
    return { status: 'error', message: 'ไม่สามารถลบบัญชีของตนเองได้' };
  }

  const target = findUserById_(users, targetId);
  if (!target) return { status: 'error', message: 'ไม่พบรหัสพนักงาน' };

  if (target.role === 'superadmin') {
    const superCount = users.filter(function(u) { return u.role === 'superadmin'; }).length;
    if (superCount <= 1) {
      return { status: 'error', message: 'ระบบต้องมี Super Admin อย่างน้อย 1 คน' };
    }
  }

  const rows = userSheet.getRange(2, 1, userSheet.getLastRow() - 1, USER_HEADERS.length).getValues();
  for (let i = 0; i < rows.length; i++) {
    if (normId_(rows[i][0]) === normId_(targetId)) {
      userSheet.deleteRow(i + 2);
      SpreadsheetApp.flush();
      return { status: 'success', version: API_VERSION, message: 'ลบรายชื่อบุคลากรเรียบร้อยแล้ว' };
    }
  }

  return { status: 'error', message: 'ไม่พบรหัสพนักงาน' };
}

function handleUpdateConfig_(payload, actorId) {
  const ss = SpreadsheetApp.openById(SPREADSHEET_ID);
  ensureSheetsExist_(ss);
  const users = readUsersFromSheet_(ss.getSheetByName('Users'));
  requireRole_(users, actorId, ['admin', 'superadmin']);

  const configSheet = ss.getSheetByName('Config');
  const data = payload.data || {};
  const sortOrder = String(data.documentSortOrder || 'date-desc').trim();
  setConfigValue_(configSheet, 'documentSortOrder', sortOrder);
  SpreadsheetApp.flush();

  return {
    status: 'success',
    version: API_VERSION,
    sortOrder: sortOrder
  };
}

/* ============================================================================
   SHEET READERS & SELF-HEALING HELPERS
   ============================================================================ */

function ensureSheetsExist_(ss) {
  let userSheet = ss.getSheetByName('Users');
  if (!userSheet || userSheet.getLastRow() === 0) {
    setupSystem();
    return;
  }

  // หากชีต Users ยังเป็นโครงสร้างเก่า (คอลัมน์ 2 เป็น PIN แทนที่จะเป็น Name) ให้อัปเกรดอัตโนมัติโดยคงรายชื่อเดิม
  const uHeader = userSheet.getRange(1, 1, 1, Math.min(6, userSheet.getLastColumn() || 1)).getValues()[0];
  if (String(uHeader[1] || '').toLowerCase() !== 'name') {
    const migratedUsers = readUsersFromSheet_(userSheet);
    userSheet.clear();
    userSheet.getRange(1, 1, 1, USER_HEADERS.length).setValues([USER_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
    userSheet.setFrozenRows(1);
    const list = migratedUsers.length ? migratedUsers : DEFAULT_USERS_SEED;
    const nowIso = new Date().toISOString();
    userSheet.getRange(2, 1, list.length, 1).setNumberFormat('@');
    userSheet.getRange(2, 1, list.length, USER_HEADERS.length).setValues(list.map(function(u) {
      return [padStaffId_(u.id), u.name, u.department, normalizeRole_(u.role), u.email || '', nowIso];
    }));
  }

  let docSheet = ss.getSheetByName('Documents');
  if (!docSheet) {
    docSheet = ss.insertSheet('Documents');
  }
  if (docSheet.getLastRow() === 0 || String(docSheet.getRange(1, 10).getValue() || '') !== 'AttachmentsJSON') {
    // อัปเกรดโครงสร้างชีต Documents เป็น 14 คอลัมน์มาตรฐาน v4.0
    docSheet.clear();
    docSheet.getRange(1, 1, 1, DOC_HEADERS.length).setValues([DOC_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
    docSheet.setFrozenRows(1);
    docSheet.getRange('A:A').setNumberFormat('@');
    docSheet.getRange('F:G').setNumberFormat('@');
    docSheet.getRange('I:I').setNumberFormat('@');
    docSheet.getRange('K:K').setNumberFormat('@');
  }

  let configSheet = ss.getSheetByName('Config');
  if (!configSheet || configSheet.getLastRow() === 0) {
    if (!configSheet) configSheet = ss.insertSheet('Config');
    configSheet.clear();
    configSheet.getRange(1, 1, 1, CONFIG_HEADERS.length).setValues([CONFIG_HEADERS]).setFontWeight('bold').setBackground('#f1f5f9');
    configSheet.setFrozenRows(1);
    const nowIso = new Date().toISOString();
    configSheet.getRange(2, 1, 2, 3).setNumberFormat('@').setValues([
      ['documentSortOrder', 'date-desc', nowIso],
      ['lastDocSeq', '0', nowIso]
    ]);
  }
}

function readUsersFromSheet_(userSheet) {
  if (!userSheet || userSheet.getLastRow() < 2) return [];
  const values = userSheet.getDataRange().getValues();
  const header = values[0].map(function(h) { return String(h || '').trim().toLowerCase(); });
  const isNewSchema = header[1] === 'name';

  const users = [];
  for (let i = 1; i < values.length; i++) {
    const r = values[i];
    const rawId = String(r[0] === null || r[0] === undefined ? '' : r[0]).trim();
    if (!rawId) continue;

    const id = padStaffId_(rawId);
    let name, department, role, email;
    if (isNewSchema) {
      name = String(r[1] || '').trim();
      department = String(r[2] || '').trim();
      role = normalizeRole_(r[3]);
      email = String(r[4] || '').trim();
    } else {
      // รองรับชีตเก่า: [ID, PIN, Name, Dept, Role, Email]
      name = String(r[2] || '').trim();
      department = String(r[3] || '').trim();
      role = normalizeRole_(r[4]);
      email = String(r[5] || '').trim();
    }
    users.push({ id: id, name: name || ('รหัส ' + id), department: department, role: role, email: email });
  }

  // รับประกันว่ามี Super Admin เสมอ
  const hasSuper = users.some(function(u) { return u.role === 'superadmin'; });
  if (!hasSuper) {
    for (let i = 0; i < users.length; i++) {
      if (normId_(users[i].id) === normId_(BOOTSTRAP_SUPERADMIN_ID)) {
        users[i].role = 'superadmin';
        break;
      }
    }
  }
  return users;
}

function readDocsFromSheet_(docSheet, users) {
  if (!docSheet || docSheet.getLastRow() < 2) return [];
  const lastRow = docSheet.getLastRow();
  const rows = docSheet.getRange(2, 1, lastRow - 1, DOC_HEADERS.length).getValues();
  const docs = [];

  for (let i = 0; i < rows.length; i++) {
    const r = rows[i];
    const id = String(r[0] || '').trim();
    if (!id) continue;

    const targetType = String(r[7] || 'all').trim().toLowerCase() === 'specific' ? 'specific' : 'all';
    const rawTargetStr = String(r[8] || '').trim();
    const targetUsers = (targetType === 'all' || rawTargetStr.toUpperCase() === 'ALL')
      ? []
      : canonicalizeIdList_(rawTargetStr.split(','), users);

    const attachments = safeJsonParse_(r[9], []);
    const ackUsers = canonicalizeIdList_(String(r[10] || '').split(','), users);
    const rawAckDetails = safeJsonParse_(r[11], {});
    const ackDetails = {};
    if (rawAckDetails && typeof rawAckDetails === 'object') {
      Object.keys(rawAckDetails).forEach(function(k) {
        const u = findUserById_(users, k);
        const cid = u ? u.id : padStaffId_(k);
        if (cid) ackDetails[cid] = String(rawAckDetails[k] || '');
      });
    }

    docs.push({
      id: id,
      title: String(r[1] || '').trim(),
      docType: String(r[2] || 'หนังสือเวียน').trim(),
      priority: normalizePriority_(r[3]),
      summary: String(r[4] || '').trim(),
      startDate: formatDateYMD_(r[5]),
      endDate: formatDateYMD_(r[6]),
      targetType: targetType,
      targetUsers: targetUsers,
      attachments: Array.isArray(attachments) ? attachments : [],
      fileUrl: (Array.isArray(attachments) && attachments[0]) ? attachments[0].url : '',
      acknowledgedUsers: ackUsers,
      acknowledgedDetails: ackDetails,
      createdBy: String(r[12] || '').trim(),
      createdAt: formatTimestamp_(r[13])
    });
  }
  return docs;
}

function readConfigMap_(configSheet) {
  const map = {};
  if (!configSheet || configSheet.getLastRow() < 2) return map;
  const rows = configSheet.getRange(2, 1, configSheet.getLastRow() - 1, 2).getValues();
  for (let i = 0; i < rows.length; i++) {
    const k = String(rows[i][0] || '').trim();
    if (k) map[k] = String(rows[i][1] || '').trim();
  }
  return map;
}

function setConfigValue_(configSheet, key, value) {
  const nowIso = new Date().toISOString();
  if (configSheet.getLastRow() >= 2) {
    const rows = configSheet.getRange(2, 1, configSheet.getLastRow() - 1, 2).getValues();
    for (let i = 0; i < rows.length; i++) {
      if (String(rows[i][0] || '').trim() === key) {
        configSheet.getRange(i + 2, 2).setNumberFormat('@').setValue(String(value));
        configSheet.getRange(i + 2, 3).setValue(nowIso);
        return;
      }
    }
  }
  const nextRow = configSheet.getLastRow() + 1;
  configSheet.getRange(nextRow, 1, 1, 3).setNumberFormat('@').setValues([[key, String(value), nowIso]]);
}

function incrementDocSeq_(configSheet, existingDocRows) {
  const cfg = readConfigMap_(configSheet);
  let maxSeq = parseInt(cfg.lastDocSeq || '0', 10) || 0;
  for (let i = 0; i < existingDocRows.length; i++) {
    const m = String(existingDocRows[i][0] || '').match(/-(\d+)$/);
    if (m) {
      const n = parseInt(m[1], 10);
      if (n > maxSeq) maxSeq = n;
    }
  }
  const next = maxSeq + 1;
  setConfigValue_(configSheet, 'lastDocSeq', String(next));
  return next;
}

/* ============================================================================
   UTILITIES & SECURITY HELPERS
   ============================================================================ */

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(25000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function requireRole_(users, actorId, allowedRoles) {
  const actor = findUserById_(users, actorId);
  if (!actor) {
    throw new Error('ไม่พบสิทธิ์ผู้ใช้งานในระบบ กรุณาเข้าสู่ระบบใหม่อีกครั้ง');
  }
  if (allowedRoles.indexOf(actor.role) === -1) {
    throw new Error('บัญชีของท่านไม่มีสิทธิ์ดำเนินการในส่วนนี้');
  }
  return actor;
}

function normId_(raw) {
  const s = String(raw === null || raw === undefined ? '' : raw).trim();
  return /^\d+$/.test(s) ? String(parseInt(s, 10)) : s.toLowerCase();
}

function padStaffId_(raw) {
  const s = String(raw === null || raw === undefined ? '' : raw).trim();
  if (/^\d+$/.test(s) && s.length < 6) {
    return s.padStart(6, '0');
  }
  return s;
}

function findUserById_(users, rawId) {
  const key = normId_(rawId);
  if (!key) return null;
  for (let i = 0; i < users.length; i++) {
    if (normId_(users[i].id) === key) return users[i];
  }
  return null;
}

function canonicalizeIdList_(arr, users) {
  const out = [];
  const seen = {};
  (arr || []).forEach(function(item) {
    const s = String(item === null || item === undefined ? '' : item).trim();
    if (!s || s.toLowerCase() === 'all') return;
    const u = findUserById_(users, s);
    const cid = u ? u.id : padStaffId_(s);
    const k = normId_(cid);
    if (!k || seen[k]) return;
    seen[k] = true;
    out.push(cid);
  });
  return out;
}

function normalizeRole_(raw) {
  const r = String(raw || 'user').trim().toLowerCase().replace(/[\s_-]+/g, '');
  if (r === 'superadmin') return 'superadmin';
  if (r === 'admin') return 'admin';
  return 'user';
}

function normalizePriority_(raw) {
  const p = String(raw || 'ปกติ').trim();
  if (p === 'ด่วนที่สุด') return 'ด่วนที่สุด';
  if (p === 'ด่วน' || p === 'ด่วนมาก') return 'ด่วน';
  return 'ปกติ';
}

function formatDateYMD_(val) {
  if (val === null || val === undefined || val === '') return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    if (isNaN(val.getTime())) return '';
    return Utilities.formatDate(val, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  const s = String(val).trim();
  if (!s) return '';
  const m = s.match(/^(\d{4})-(\d{1,2})-(\d{1,2})/);
  if (m) {
    let y = parseInt(m[1], 10);
    if (y > 2400) y -= 543;
    return y + '-' + String(m[2]).padStart(2, '0') + '-' + String(m[3]).padStart(2, '0');
  }
  const d = new Date(s);
  if (!isNaN(d.getTime())) {
    return Utilities.formatDate(d, 'Asia/Bangkok', 'yyyy-MM-dd');
  }
  return '';
}

function formatTimestamp_(val) {
  if (!val) return '';
  if (Object.prototype.toString.call(val) === '[object Date]') {
    return isNaN(val.getTime()) ? '' : val.toISOString();
  }
  return String(val).trim();
}

function safeJsonParse_(str, fallback) {
  if (!str) return fallback;
  if (typeof str === 'object') return str;
  try {
    return JSON.parse(String(str));
  } catch (e) {
    return fallback;
  }
}

function extractDriveId_(text) {
  const s = String(text || '');
  const m = s.match(/\/file\/d\/([a-zA-Z0-9_-]+)/) || s.match(/[?&]id=([a-zA-Z0-9_-]+)/);
  return m ? m[1] : '';
}

function trashDriveFileSafe_(fileId) {
  try {
    if (fileId) DriveApp.getFileById(fileId).setTrashed(true);
  } catch (e) {
    Logger.log('Trash file warning (' + fileId + '): ' + e.toString());
  }
}

function jsonResponse_(obj) {
  return ContentService
    .createTextOutput(JSON.stringify(obj))
    .setMimeType(ContentService.MimeType.JSON);
}
