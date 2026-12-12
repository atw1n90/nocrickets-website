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
    const orderConfirmation = { value: '', defaultValue: '' };
    const orderFields = [
      'brand-hours', 'legal-identity', 'l-bg-book', 'l-bg-capture', 'l-bg-faq', 'l-bg-all',
      'biz-description', 'webhook-source', 'booking-subdomain', 'white-label-domain',
      'custom-lead-fields', 'urgent-examples', 'urgent-action', 'popular-products', 'supported-brands', 'other-payment-methods',
      ...Array.from({ length: 10 }, (_, index) => ['faq-q-' + (index + 1), 'faq-a-' + (index + 1)]).flat(),
    ];
    const button = { classList: { toggle() {} } };
    const translatedOrderOptions = {
      'fulfillment-pickup-label': ['Store pickup', 'Recogida en tienda'],
      'fulfillment-delivery-label': ['Local delivery', 'Entrega local'],
      'fulfillment-national-label': ['National shipping', 'Envíos nacionales'],
      'pm-cash-label': ['Cash', 'Efectivo'],
      'pm-transfer-label': ['Bank transfer', 'Transferencia bancaria'],
      'pm-card-label': ['Card', 'Tarjeta'],
      'l-other-payment-methods': ['Other payment methods (optional)', 'Otros métodos de pago (opcional)'],
      'pm-on-delivery-label': ['Cash on delivery, if available', 'Pago contraentrega, si aplica'],
      'ph-record-label': [
        'The bot records the payment preference and an advisor confirms it later',
        'El bot solo registra la preferencia de pago. Un asesor la confirma después.',
      ],
      'ph-noask-label': ['The bot does not ask for a payment method', 'El bot no pregunta por el método de pago'],
      'ph-ifasked-label': [
        'The bot explains payment methods only when asked',
        'El bot informa sobre los métodos de pago solo si el cliente pregunta',
      ],
      'rule-inventory-label': ['Do not guarantee inventory', 'No garantizar la disponibilidad de productos'],
      'rule-compat-label': ['Do not guarantee compatibility', 'No garantizar la compatibilidad'],
      'rule-payment-label': ['Do not finalize payment in chat', 'No finalizar pagos en el chat'],
      'rule-diagnosis-label': ['Do not diagnose product issues', 'No diagnosticar problemas del producto'],
      'of-vbrand-label': ['Product brand', 'Marca del producto'],
      'of-vmodel-label': ['Model or variant', 'Modelo o variante'],
      'of-vyear-label': ['Size, color, or other specifications', 'Talla, color u otras especificaciones'],
      'of-vin-label': ['SKU or product reference (optional)', 'SKU o referencia del producto (opcional)'],
      'rule-human-label': ['An advisor confirms the final order details', 'Un asesor confirma los detalles finales del pedido'],
    };
    const fields = {
      'hours-body': hours, 'services-rows': services, 'email-content': email,
      'btn-en': button, 'btn-es': button, 'fulfillment-message': orderConfirmation
    };
    for (const id of Object.keys(translatedOrderOptions)) {
      assert.ok(html.includes('id="' + id + '"'), id);
      fields[id] = {};
    }
    for (const id of orderFields) {
      assert.ok(html.includes('id="' + id + '"'), id);
      fields[id] = {};
    }
    const categories = { value: 'Client-provided product categories' };
    fields['product-categories'] = categories;
    const sandbox = vm.createContext({
      document: {
        documentElement: {},
        getElementById: id => fields[id] || null,
        createElement(tag) {
          if (tag === 'tr') {
            const timeCell = () => ({ value: '', querySelector() { return this; } });
            return { cells: [{}, timeCell(), timeCell(), { checked: false }] };
          }
          const nodes = { input: { value: '' }, select: { value: '', options: [{}, {}, {}] }, button: {} };
          return { style: {}, querySelector: selector => nodes[selector] };
        }
      },
      window: { addEventListener() {} },
      updateBookingPreview() {}
    });
    vm.runInContext(script.slice(start, end), sandbox);
    sandbox.setLang('en');
    fields['other-payment-methods'].value = 'Mobile wallet, Local transfer';
    const initialEmail = email.value;
    assert.ok(initialEmail);
    for (const [id, [english]] of Object.entries(translatedOrderOptions)) assert.equal(fields[id].innerHTML, english, id);
    assert.match(categories.placeholder, /^Home goods/);
    assert.match(fields['popular-products'].placeholder, /^Reusable bottle/);
    assert.match(fields['supported-brands'].placeholder, /^List the brands/);
    assert.match(orderConfirmation.value, /^Your request/);
    assert.equal(fields['brand-hours'].innerHTML, 'open 24 hours');
    assert.equal(sandbox.document.documentElement.lang, 'en');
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
    for (const [id, [, spanish]] of Object.entries(translatedOrderOptions)) assert.equal(fields[id].innerHTML, spanish, id);
    assert.match(categories.placeholder, /^Artículos para el hogar/);
    assert.equal(fields['other-payment-methods'].placeholder, 'Escribe los nombres separados por comas');
    assert.equal(fields['other-payment-methods'].value, 'Mobile wallet, Local transfer');
    assert.match(fields['popular-products'].placeholder, /^Botella reutilizable/);
    assert.match(fields['supported-brands'].placeholder, /^Escribe las marcas/);
    assert.equal(sandbox.document.documentElement.lang, 'es');
    assert.equal(sandbox.document.title, 'NoCrickets — Formulario de registro');
    const validate = (type, validity) => {
      let message;
      sandbox.localizeValidation({ target: { type, validity, setCustomValidity(value) { message = value; } } });
      return message;
    };
    assert.equal(validate('text', { valueMissing: true }), 'Completa este campo.');
    assert.equal(validate('email', { typeMismatch: true }), 'Ingresa un correo electrónico válido.');
    assert.equal(validate('url', { typeMismatch: true }), 'Ingresa una URL válida, incluido https://.');
    assert.equal(fields['brand-hours'].innerHTML, 'Abierto las 24 horas');
    assert.match(fields['legal-identity'].innerHTML, /^NoCrickets es un nombre comercial/);
    assert.equal(fields['l-bg-book'].innerHTML, 'Recopilar solicitudes de cita');
    assert.equal(fields['l-bg-all'].innerHTML, 'Los tres objetivos');
    assert.match(fields['biz-description'].placeholder, /^Ejemplo:/);
    assert.match(fields['urgent-examples'].placeholder, /^Ejemplo:/);
    for (let index = 1; index <= 10; index++) {
      assert.equal(fields['faq-q-' + index].placeholder, 'Pregunta ' + index);
      assert.equal(fields['faq-a-' + index].placeholder, 'Respuesta aprobada ' + index);
    }
    assert.equal(monday.cells[1].placeholder, '9:00 a. m.');
    assert.match(orderConfirmation.value, /^Tu solicitud/);
    orderConfirmation.value = 'Mi mensaje personalizado';
    assert.equal(categories.value, 'Client-provided product categories');
    assert.match(customRow.querySelector('button').title, /Eliminar/);
    assert.equal(customRow.querySelector('select').options[1].textContent, 'Sí');
    email.value = 'My custom follow-up';
    sandbox.setLang('en');
    assert.equal(email.value, 'My custom follow-up');
    assert.equal(orderConfirmation.value, 'Mi mensaje personalizado');
    assert.equal(validate('email', { typeMismatch: true }), 'Enter a valid email address.');
    assert.equal(fields['faq-q-10'].placeholder, 'Question 10');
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

  test(file + ' saves optional regional methods alongside selected payment methods', () => {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
    const collector = html.match(/function collectFormData\(\) \{[^]*?\n}/)[0];
    assert.doesNotMatch(html, /name="payment-methods" value="(?:Nequi|Daviplata)"/);
    const other = { value: '  Mobile wallet, , Local transfer  ' };
    const standard = [{ value: 'Efectivo' }, { value: 'Tarjeta' }];
    const sandbox = vm.createContext({
      T: { en: { days: [] } },
      currentLang: 'en',
      document: {
        getElementById: id => id === 'other-payment-methods' ? other : { value: '' },
        querySelector: () => null,
        querySelectorAll: selector => selector === 'input[name="payment-methods"]:checked' ? standard : [],
      },
    });
    vm.runInContext(collector, sandbox);
    assert.equal(sandbox.collectFormData().paymentMethods, 'Efectivo, Tarjeta, Mobile wallet, Local transfer');
    standard.length = 0;
    assert.equal(sandbox.collectFormData().paymentMethods, 'Mobile wallet, Local transfer');
    other.value = ' , ';
    assert.equal(sandbox.collectFormData().paymentMethods, '');
    standard.push({ value: 'Tarjeta' });
    assert.equal(sandbox.collectFormData().paymentMethods, 'Tarjeta');
  });
}
