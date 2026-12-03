const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

for (const file of ['onboarding/index.html', 'onboarding/es/index.html']) {
  test(file + ' keeps entered values when the language changes', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8');
    const script = html.match(/<script>([^]*?)<\/script>/)[1];
    const start = script.indexOf('const T =');
    const end = script.indexOf('const SCRIPT_URL');
    const hours = { rows: [], appendChild(row) { this.rows.push(row); } };
    const services = {
      rows: [],
      dataset: {},
      appendChild(row) { this.rows.push(row); },
      querySelectorAll() { return this.rows; }
    };
    const email = { value: '', defaultValue: '' };
    const button = { classList: { toggle() {} } };
    const fields = {
      'hours-body': hours, 'services-rows': services, 'email-content': email,
      'btn-en': button, 'btn-es': button
    };
    const sandbox = vm.createContext({
      document: {
        getElementById: id => fields[id] || null,
        createElement(tag) {
          if (tag === 'tr') return { cells: [{}, { value: '' }, { value: '' }, { checked: false }] };
          const nodes = { input: { value: '' }, select: { value: '', options: [{}, {}, {}] }, button: {} };
          return { style: {}, querySelector: selector => nodes[selector] };
        }
      },
      window: { addEventListener() {} },
      updateBookingPreview() {}
    });
    vm.runInContext(script.slice(start, end), sandbox);
    sandbox.setLang('en');
    const initialEmail = email.value;
    assert.ok(initialEmail);
    const monday = hours.rows[0];
    monday.cells[1].value = '9:30 AM';
    monday.cells[3].checked = true;
    const initialDay = monday.cells[0].textContent;
    sandbox.addServiceRow();
    const customRow = services.rows.at(-1);
    customRow.querySelector('input').value = 'Brake inspection';
    customRow.querySelector('select').value = 'yes';
    services.rows.shift();
    const rowCount = services.rows.length;
    sandbox.setLang('es');
    assert.notEqual(monday.cells[0].textContent, initialDay);
    assert.notEqual(email.value, initialEmail);
    assert.match(customRow.querySelector('button').title, /Eliminar/);
    assert.equal(customRow.querySelector('select').options[1].textContent, 'Sí');
    email.value = 'My custom follow-up';
    sandbox.setLang('en');
    assert.equal(email.value, 'My custom follow-up');
    assert.equal(hours.rows[0], monday);
    assert.equal(monday.cells[1].value, '9:30 AM');
    assert.equal(monday.cells[3].checked, true);
    assert.equal(services.rows.length, rowCount);
    assert.equal(services.rows.at(-1), customRow);
    assert.equal(customRow.querySelector('input').value, 'Brake inspection');
    assert.equal(customRow.querySelector('select').value, 'yes');
    email.value = '';
    services.rows.length = 0;
    sandbox.setLang('es');
    assert.equal(email.value, '');
    assert.equal(services.rows.length, 0);
  });
}
