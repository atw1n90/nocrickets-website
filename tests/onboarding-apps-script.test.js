const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const source = fs.readFileSync(path.join(__dirname, '..', 'apps-script', 'nocrickets_onboarding_submission_v1.7.gs'), 'utf8');

test('Apps Script verifies before saving and attaches the PDF and exact bot JSON', () => {
  const data = {
    submissionId: '12345678-1111-4111-8111-123456789abc',
    turnstileToken: 'mock-token',
    selectedPlan: 'growth',
    bizName: 'Test <Shop>',
    bizType: 'Parts',
    bizDescription: '=1+1',
    bizEmail: 'shop@example.com',
    bizPhone: '+1 555 0100',
    leadName: 'Sample Lead',
    leadEmail: 'lead@example.com',
    botConfig: { botType: 'order_intake', business: { name: 'Test <Shop>' } }
  };
  const rows = [['Timestamp', 'bizName']];
  const emails = [];
  const errors = [];
  let dropWrite = false;
  let verifyUnavailable = false;
  let sheetUnavailable = false;
  let writeUnavailable = false;
  let pdfFails = false;
  let sheetOpens = 0;
  let mailFails = false;
  let hostname = 'wrong.example';
  const sheet = {
    getLastColumn: () => rows[0].length,
    getMaxColumns: () => 100,
    getLastRow: () => rows.length,
    appendRow: row => {
      if (writeUnavailable) throw Error('mock write failure');
      if (!dropWrite) rows.push(row);
    },
    getSheetId: () => 0,
    getRange(row, column, count = 1, width = 1) {
      return {
        getValues: () => [Array.from({ length: width }, (_, i) => rows[row - 1]?.[column - 1 + i] ?? '')],
        setValues: ([headers]) => { rows[row - 1] = headers; },
        getValue: () => rows[row - 1][column - 1],
        setValue: value => { rows[row - 1][column - 1] = value; },
        createTextFinder(id) {
          return {
            matchEntireCell() { return this; },
            findNext() {
              const index = rows.slice(row - 1, row - 1 + count).findIndex(values => values[column - 1] === id);
              return index < 0 ? null : { getRow: () => row + index };
            }
          };
        }
      };
    }
  };
  const context = vm.createContext({
    console: { error: message => errors.push(message), info() {} },
    PropertiesService: {
      getScriptProperties: () => ({ getProperty: key => key === 'TURNSTILE_SECRET_KEY' ? 'mock-secret' : 'mock-sheet-id' })
    },
    UrlFetchApp: {
      fetch(url, request) {
        if (verifyUnavailable) throw Error('mock verification access failure');
        assert.equal(url, 'https://challenges.cloudflare.com/turnstile/v0/siteverify');
        assert.equal(request.payload.secret, 'mock-secret');
        assert.equal(request.payload.response, 'mock-token');
        return { getResponseCode: () => 200, getContentText: () => JSON.stringify({ success: true, hostname, action: 'onboarding' }) };
      }
    },
    SpreadsheetApp: {
      openById(id) {
        if (sheetUnavailable) throw Error('mock spreadsheet access failure');
        assert.equal(id, 'mock-sheet-id');
        sheetOpens++;
        return { getSheetByName: name => name === 'Sheet1' ? sheet : null };
      },
      flush() {}
    },
    LockService: { getScriptLock: () => ({ waitLock() {}, releaseLock() {} }) },
    Utilities: {
      newBlob(content, type, name) {
        return {
          content, type, name,
          getAs(mime) { if (pdfFails) throw Error('mock'); this.type = mime; return this; },
          setName(value) { this.name = value; return this; }
        };
      }
    },
    MailApp: { sendEmail(message) { if (mailFails) throw Error('mock'); emails.push(message); } },
    ContentService: { MimeType: { JSON: 'json' }, createTextOutput: value => ({ setMimeType: () => JSON.parse(value) }) }
  });
  vm.runInContext(source, context);
  const submit = () => context.doPost({ postData: { contents: JSON.stringify(data) } });

  assert.equal(submit().reason, 'verification');
  assert.equal(sheetOpens, 0);
  hostname = 'onboarding.nocrickets.co';
  assert.deepEqual(submit(), { status: 'ok', row: 2, backupSent: true });
  assert.deepEqual(submit(), { status: 'ok', row: 2, backupSent: true });
  assert.equal(rows.length, 2);
  assert.equal(emails.length, 1);
  assert.equal(rows[1][rows[0].indexOf('bizDescription')], "'=1+1");
  assert.equal(emails[0].to, 'hello@nocrickets.co');
  assert.equal(emails[0].attachments[0].name, 'onboarding.pdf');
  assert.equal(emails[0].attachments[0].type, 'application/pdf');
  assert.match(emails[0].attachments[0].content, /Test &lt;Shop&gt;/);
  assert.equal(emails[0].attachments[1].name, 'bot-config.json');
  assert.deepEqual(JSON.parse(emails[0].attachments[1].content), data.botConfig);

  mailFails = true;
  data.submissionId = '12345678-1111-4111-8111-123456789abd';
  assert.deepEqual(submit(), { status: 'ok', row: 3, backupSent: false });
  assert.equal(rows[2][rows[0].indexOf('Backup status')], 'Failed');
  assert.ok(errors.includes('Onboarding backup failed during MailApp.sendEmail'));

  mailFails = false;
  pdfFails = true;
  data.submissionId = '12345678-1111-4111-8111-123456789abe';
  assert.deepEqual(submit(), { status: 'ok', row: 4, backupSent: false });
  assert.ok(errors.includes('Onboarding backup failed during attachment creation'));

  dropWrite = true;
  data.submissionId = '12345678-1111-4111-8111-123456789abf';
  assert.deepEqual(submit(), { status: 'error', code: 'ROW-CHECK' });
  assert.equal(rows.length, 4);
  assert.equal(emails.length, 1);
  assert.ok(errors.includes('Onboarding row could not be verified after append'));

  verifyUnavailable = true;
  assert.deepEqual(submit(), { status: 'error', code: 'VERIFY-SERVICE' });
  verifyUnavailable = false;
  sheetUnavailable = true;
  assert.deepEqual(submit(), { status: 'error', code: 'SHEET-OPEN' });
  sheetUnavailable = false;
  writeUnavailable = true;
  assert.deepEqual(submit(), { status: 'error', code: 'SHEET-WRITE' });
  assert.deepEqual(context.doPost({ postData: { contents: '{' } }), { status: 'error', code: 'FORM-DATA' });
});
