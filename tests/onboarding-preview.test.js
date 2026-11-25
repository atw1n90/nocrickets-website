const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const test = require('node:test');
const vm = require('node:vm');

for (const file of ['onboarding/index.html', 'onboarding/es/index.html']) {
  test(file + ' confirms a private preview after a successful submission', async () => {
    const html = fs.readFileSync(path.join(__dirname, '..', file), 'utf8').replace(/\r\n/g, '\n');
    const script = html.match(/<script>([^]*?)<\/script>/)[1];
    new vm.Script(script);
    assert.doesNotMatch(html, /buy\.stripe\.com|Pay now|Pagar ahora/i);
    assert.match(html, /'success-title': t\.successTitle, 'success-detail': t\.successDetail/);
    assert.match(html, /private preview.*approve it.*payment link/);
    assert.match(html, /vista previa privada.*apruebes.*enlace de pago/);

    const handler = script.match(/async function handleSubmit\(e\) \{[^]*?\n}/)[0];
    const endpoint = script.match(/^const SCRIPT_URL = .+;$/m)[0];
    const translations = script.slice(script.indexOf('const T ='), script.indexOf('let currentLang ='));
    for (const lang of ['en', 'es']) {
      for (const ok of [true, false]) {
        const elements = {
          'btn-submit': { style: {} },
          'success-msg': { style: { display: 'none' } },
          'submit-note': { style: {} },
          'addon-whitelabel': { checked: false }
        };
        const sent = [];
        const alerts = [];
        const botConfig = { mapperSafeValues: { BusinessName: 'Example Parts' } };
        const sandbox = vm.createContext({
          currentLang: lang,
          document: {
            getElementById: id => elements[id],
            querySelector: () => ({ value: 'growth' })
          },
          collectFormData: () => ({ bizName: 'Example Parts' }),
          applyBookingEligibility() {},
          deriveBookingMode: () => 'not_applicable',
          deriveBookingUrl: () => '',
          getServiceNames: () => [],
          collectStructuredServices: () => [],
          buildBotConfig: () => botConfig,
          alert: message => alerts.push(message),
          fetch: async (url, request) => {
            sent.push({ url, method: request.method, body: JSON.parse(request.body) });
            return { ok };
          }
        });
        vm.runInContext([endpoint, translations, handler].join('\n'), sandbox);
        await sandbox.handleSubmit({ preventDefault() {} });
        assert.equal(sent.length, 1);
        assert.match(sent[0].url, /^https:\/\/script\.google\.com\//);
        assert.equal(sent[0].method, 'POST');
        assert.equal(sent[0].body.selectedPlan, 'growth');
        assert.deepEqual(sent[0].body.botConfig, botConfig);
        assert.equal(elements['success-msg'].style.display, ok ? 'block' : 'none');
        assert.equal(elements['btn-submit'].disabled, ok);
        assert.deepEqual(alerts, ok ? [] : [lang === 'es'
          ? 'Ocurrió un error. Inténtalo de nuevo.'
          : 'Something went wrong. Please try again.']);
      }
    }
  });
}
