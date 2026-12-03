const ADMIN_EMAIL = 'hello@nocrickets.co';
const EXPECTED_HOSTNAME = 'onboarding.nocrickets.co';
const EXPECTED_ACTION = 'onboarding';
const SHEET_NAME = 'Sheet1';
const SUBMISSION_ID = 'Submission ID';
const BACKUP_STATUS = 'Backup status';

const REQUIRED_HEADERS = [
  'Timestamp',
  'selectedPlan', 'whiteLabelAddon', 'formLang', 'botType',
  'bizName', 'bizType', 'bizDescription', 'bizAddress', 'bizWebsite',
  'bizEmail', 'bizPhone', 'bizWhatsapp', 'bizSocial', 'contactMethod',
  'botSlug', 'webhookSource',
  'hours', 'appointments', 'advanceBooking', 'blackoutDates',
  'bookingWorkflow', 'bookingSetupType', 'bookingMode', 'bookingUrl',
  'resolvedBookingUrl', 'bookingSubdomain', 'whiteLabelBookingDomain',
  'domainAccess', 'bookingNotes',
  'requiredLeadFields', 'customLeadFields',
  'services', 'service1', 'service2', 'service3', 'servicesJson',
  'serviceNotes', 'competitors',
  'langPref', 'tone', 'teamName', 'avoidWords', 'botGoal', 'naturalGreeting',
  'faq', 'structuredFaqs', 'escalationRules', 'hasUrgentSituations',
  'urgentExamples', 'urgentAction', 'neverSay',
  'leadName', 'leadEmail', 'followupSpeed', 'followupMethod',
  'leadNotes', 'approveEmail', 'emailContent',
  'brandColors', 'tagline', 'brandNotes',
  'productCategories', 'popularProducts', 'supportedBrands',
  'fulfillmentOptions', 'deliveryAreas', 'paymentMethods', 'paymentHandling',
  'orderFields', 'fulfillmentMessage', 'orderBotRules', 'photoHandling',
  'mapperSafeJson', 'botConfigJson'
];

function doPost(e) {
  let code = 'FORM-DATA';
  try {
    const raw = e?.postData?.contents || '';
    if (!raw || raw.length > 250000) return jsonResponse_({ status: 'error', code });
    const data = JSON.parse(raw);
    if (!data || typeof data !== 'object'
        || !/^[\da-f-]{36}$/i.test(data.submissionId || '')
        || !['starter', 'growth', 'pro'].includes(data.selectedPlan)
        || !data.botConfig || typeof data.botConfig !== 'object'
        || !['bizName', 'bizType', 'bizDescription', 'bizEmail', 'bizPhone', 'leadName', 'leadEmail']
          .every(key => typeof data[key] === 'string' && data[key].trim())) {
      return jsonResponse_({ status: 'error', code });
    }

    code = 'VERIFY-SERVICE';
    const props = PropertiesService.getScriptProperties();
    if (!verifyTurnstile_(data.turnstileToken, props.getProperty('TURNSTILE_SECRET_KEY'))) {
      return jsonResponse_({ status: 'error', reason: 'verification' });
    }

    code = 'SHEET-OPEN';
    const ss = SpreadsheetApp.openById(props.getProperty('ONBOARDING_SHEET_ID'));
    const sheet = ss.getSheetByName(SHEET_NAME);
    if (!sheet) throw new Error('Missing onboarding sheet tab');
    const timestamp = new Date().toISOString();
    code = 'SHEET-WRITE';
    const saved = saveSubmission_(sheet, data, timestamp);
    if (!saved) return jsonResponse_({ status: 'error', code: 'ROW-CHECK' });
    if (saved.existing) {
      return jsonResponse_({ status: 'ok', row: saved.row, backupSent: saved.backupSent });
    }

    console.info('Onboarding row verified', sheet.getSheetId(), saved.row, data.submissionId);
    let backupSent = false;
    let backupStage = 'attachment creation';
    try {
      const attachments = buildBackupAttachments_(data, timestamp);
      backupStage = 'MailApp.sendEmail';
      sendBackup_(data, attachments);
      backupSent = true;
    } catch (err) {
      console.error('Onboarding backup failed during ' + backupStage, data.submissionId);
    }
    try {
      sheet.getRange(saved.row, saved.backupColumn).setValue(backupSent ? 'Sent' : 'Failed');
    } catch (err) {
      console.error('Could not update onboarding backup status', data.submissionId);
    }
    return jsonResponse_({ status: 'ok', row: saved.row, backupSent });
  } catch (err) {
    console.error('Onboarding save failed', code, err.name);
    return jsonResponse_({ status: 'error', code });
  }
}

function doGet() {
  return jsonResponse_({ status: 'ok', message: 'NoCrickets Onboarding GAS v1.7.2' });
}

function verifyTurnstile_(token, secret) {
  if (!secret || typeof token !== 'string' || !token || token.length > 2048) return false;
  const response = UrlFetchApp.fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
    method: 'post',
    payload: { secret, response: token },
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) return false;
  const result = JSON.parse(response.getContentText());
  return result.success === true && result.hostname === EXPECTED_HOSTNAME && result.action === EXPECTED_ACTION;
}

function saveSubmission_(sheet, data, timestamp) {
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const headers = ensureHeaders_(sheet, [...REQUIRED_HEADERS, SUBMISSION_ID, BACKUP_STATUS]);
    const idColumn = headers.indexOf(SUBMISSION_ID) + 1;
    const backupColumn = headers.indexOf(BACKUP_STATUS) + 1;
    const lastRow = sheet.getLastRow();
    const previous = lastRow > 1
      ? sheet.getRange(2, idColumn, lastRow - 1, 1).createTextFinder(data.submissionId).matchEntireCell(true).findNext()
      : null;
    if (previous) {
      const row = previous.getRow();
      return { existing: true, row, backupSent: sheet.getRange(row, backupColumn).getValue() === 'Sent' };
    }
    const row = headers.map(header => {
      if (header === SUBMISSION_ID) return data.submissionId;
      if (header === BACKUP_STATUS) return 'Pending';
      const value = valueForHeader_(header, data, timestamp);
      // Keep untrusted answers as text, even if they start with a spreadsheet formula.
      return /^[\s\uFEFF]*[=+@-]/.test(value) ? "'" + value : value;
    });
    sheet.appendRow(row);
    SpreadsheetApp.flush();
    const savedRow = sheet.getLastRow();
    const savedCell = savedRow > 1
      ? sheet.getRange(2, idColumn, savedRow - 1, 1).createTextFinder(data.submissionId).matchEntireCell(true).findNext()
      : null;
    if (!savedCell) {
      console.error('Onboarding row could not be verified after append', data.submissionId);
      return null;
    }
    return { existing: false, row: savedCell.getRow(), backupColumn };
  } finally {
    lock.releaseLock();
  }
}

function ensureHeaders_(sheet, requiredHeaders) {
  const lastColumn = sheet.getLastColumn();
  let headers = [];
  if (sheet.getLastRow() > 0 && lastColumn > 0) {
    headers = sheet.getRange(1, 1, 1, lastColumn).getValues()[0]
      .map(value => String(value || '').trim());
  }
  if (!headers.length || headers[0] === '') {
    writeHeaders_(sheet, requiredHeaders);
    return requiredHeaders.slice();
  }
  requiredHeaders.forEach(header => {
    if (!headers.includes(header)) headers.push(header);
  });
  if (headers.length > lastColumn) writeHeaders_(sheet, headers);
  return headers;
}

function writeHeaders_(sheet, headers) {
  const available = sheet.getMaxColumns();
  if (headers.length > available) sheet.insertColumnsAfter(available, headers.length - available);
  sheet.getRange(1, 1, 1, headers.length).setValues([headers]);
}

function valueForHeader_(header, data, timestamp) {
  if (header === 'Timestamp') return timestamp;
  if (header === 'botConfigJson') return prettyJsonString_(data.botConfigJson);
  if (header === 'mapperSafeJson') return prettyJsonString_(data.mapperSafeJson);
  if (header === 'servicesJson') return prettyJsonString_(data.servicesJson);

  const orderIntakePassthrough = [
    'productCategories','popularProducts','supportedBrands','fulfillmentOptions',
    'deliveryAreas','paymentMethods','paymentHandling','orderFields',
    'fulfillmentMessage','orderBotRules','photoHandling'
  ];
  if (orderIntakePassthrough.includes(header)) {
    if (data[header] !== undefined && data[header] !== null && data[header] !== '') {
      return String(data[header]);
    }
    if (data.botConfig && data.botConfig.orderIntake) {
      const oi = data.botConfig.orderIntake;
      const fieldMap = {
        productCategories: oi.productCategories,
        popularProducts: oi.popularProducts,
        supportedBrands: oi.supportedBrands,
        fulfillmentOptions: oi.fulfillmentOptions,
        deliveryAreas: oi.deliveryAreas,
        paymentMethods: oi.paymentMethods,
        paymentHandling: oi.paymentHandling,
        orderFields: oi.orderFields,
        fulfillmentMessage: oi.fulfillmentMessage,
        orderBotRules: oi.rules ? JSON.stringify(oi.rules) : '',
        photoHandling: oi.photoHandling,
      };
      return fieldMap[header] !== undefined ? String(fieldMap[header] || '') : '';
    }
    return '';
  }

  const val = data[header];
  if (val === undefined || val === null) return '';
  if (typeof val === 'object') return JSON.stringify(val);
  return String(val);
}

function prettyJsonString_(value) {
  if (!value) return '';
  try {
    if (typeof value === 'object') return JSON.stringify(value, null, 2);
    return JSON.stringify(JSON.parse(value), null, 2);
  } catch (err) {
    return String(value);
  }
}

function escapeHtml_(value) {
  const entities = { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' };
  return String(value).replace(/[&<>"']/g, char => entities[char]);
}

function buildBackupAttachments_(data, timestamp) {
  const heading = escapeHtml_(data.bizName.trim());
  const sections = REQUIRED_HEADERS.filter(header => !['botConfigJson', 'mapperSafeJson', 'servicesJson'].includes(header))
    .map(header => [header, valueForHeader_(header, data, timestamp)])
    .filter(([, value]) => value !== '')
    .map(([header, value]) => {
      const label = header.replace(/([a-z])([A-Z])/g, '$1 $2').replace(/^./, letter => letter.toUpperCase());
      return '<h2>' + escapeHtml_(label) + '</h2><div>' + escapeHtml_(value) + '</div>';
    }).join('');
  const html = '<html><head><meta charset="utf-8"><style>body{font:11pt Arial;color:#222}' +
    'h2{font-size:12pt;margin:14pt 0 4pt;page-break-after:avoid}' +
    'div{white-space:pre-wrap;word-wrap:break-word}</style></head><body>' +
    '<h1>NoCrickets Onboarding</h1><p>' + heading + '</p>' + sections + '</body></html>';
  const pdf = Utilities.newBlob(html, 'text/html', 'onboarding.html')
    .getAs('application/pdf').setName('onboarding.pdf');
  const json = Utilities.newBlob(JSON.stringify(data.botConfig, null, 2), 'application/json', 'bot-config.json');
  return [pdf, json];
}

function sendBackup_(data, attachments) {
  const name = data.bizName.replace(/[\r\n]/g, ' ').trim().slice(0, 100);
  MailApp.sendEmail({
    to: ADMIN_EMAIL,
    subject: 'New NoCrickets Onboarding - ' + name,
    body: 'Saved to Sheet1. The questionnaire and bot configuration are attached.\nReference: ' + data.submissionId,
    attachments
  });
}

function jsonResponse_(body) {
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}
