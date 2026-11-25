const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

const root = path.join(__dirname, '..');

for (const file of ['onboarding/index.html', 'onboarding/es/index.html']) {
  test(file + ' gates booking fields and the submitted bot configuration', () => {
    const html = fs.readFileSync(path.join(root, file), 'utf8').replace(/\r\n/g, '\n');
    const selections = {};
    const fields = new Map();
    const document = {
      getElementById(id) {
        if (!fields.has(id)) fields.set(id, { style: {} });
        return fields.get(id);
      },
      querySelector(selector) {
        const value = selections[selector.match(/name="([^"]+)"/)[1]];
        return value ? { value } : null;
      }
    };
    const names = [
      'handleBotTypeChange', 'acceptsAppointments', 'canSetUpBookingPage',
      'applyBookingEligibility', 'deriveBookingMode', 'deriveBookingUrl',
      'slugify', 'normalizeDomain', 'urlFromDomainOrUrl', 'buildFeatureFlags',
      'buildBotConfig', 'toggleConditionalSections'
    ];
    const source = names.map(name => html.match(new RegExp('function ' + name + '\\([^]*?\\n}'))[0]).join('\n');
    const sandbox = vm.createContext({
      document,
      updateBookingPreview() {},
      collectStructuredServices: () => [],
      collectStructuredFaqs: () => [],
      getRecommendedMaxAICalls: () => 5,
      getCheckedValues: () => [],
      getServiceSummary: () => ''
    });
    vm.runInContext(source, sandbox);

    function check(plan, appointments, botType, setup, expected) {
      Object.assign(selections, { plan, appt: appointments, 'bot-type': botType, 'booking-setup': setup });
      sandbox.handleBotTypeChange();
      const formData = {
        selectedPlan: plan, appointments, botType, bookingSetupType: setup,
        bookingSubdomain: 'booking-spa.nocrickets.co', domainAccess: 'Old DNS notes',
        bookingUrl: 'https://example.com/book', productCategories: 'Auto parts'
      };
      sandbox.applyBookingEligibility(formData);
      const config = sandbox.buildBotConfig(formData, plan, false);
      assert.deepEqual({
        setupVisible: document.getElementById('booking-setup-field').style.display !== 'none'
          && document.getElementById('booking-workflow-section').style.display !== 'none',
        mode: config.mapperSafeValues.BookingMode,
        url: config.mapperSafeValues.BookingURL,
        page: config.features.booking_page,
        sync: config.features.calendar_sync
      }, expected);
      if (!expected.page) {
        assert.equal(config.deployment.booking_subdomain, '');
        assert.equal(config.deployment.domain_access_notes, '');
      }
      if (botType === 'order_intake') {
        assert.equal(config.orderIntake.enabled, true);
        assert.equal(config.orderIntake.productCategories, 'Auto parts');
      }
    }

    check('growth', 'Appointments only', 'booking', 'NoCrickets booking page',
      { setupVisible: true, mode: 'link', url: 'https://booking-spa.nocrickets.co', page: true, sync: true });
    check('pro', 'Both', 'order_intake', 'NoCrickets booking page',
      { setupVisible: false, mode: 'not_applicable', url: '', page: false, sync: false });
    check('growth', 'Walk-ins welcome', 'service_lead', 'NoCrickets booking page',
      { setupVisible: false, mode: 'not_applicable', url: '', page: false, sync: false });
    check('starter', 'Both', 'booking', 'NoCrickets booking page',
      { setupVisible: false, mode: 'callback', url: '', page: false, sync: false });
    check('pro', 'Both', 'booking', 'Existing booking URL',
      { setupVisible: true, mode: 'link', url: 'https://example.com/book', page: false, sync: false });
    check('pro', 'Both', 'booking', 'No online booking',
      { setupVisible: true, mode: 'callback', url: '', page: false, sync: false });
  });
}
