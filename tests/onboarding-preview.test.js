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
      for (const outcome of ['saved', 'saved-without-email', 'rejected', 'http-error', 'challenge-error', 'verification-rejected', 'sheet-write', 'unrecognized-code']) {
        const saved = outcome.startsWith('saved');
        const elements = {
          'btn-submit': { style: {} },
          'success-msg': { style: { display: 'none' } },
          'submit-note': { style: {} },
          'submission-error': { hidden: true, dataset: {} },
          'download-answers': { hidden: true },
          'addon-whitelabel': { checked: false }
        };
        const sent = [];
        const downloads = [];
        const botConfig = { mapperSafeValues: { BusinessName: 'Example Parts' } };
        const sandbox = vm.createContext({
          currentLang: lang,
          crypto: require('node:crypto'),
          AbortSignal,
          downloadOnboardingAnswers: data => downloads.push(data),
          verifyOnboardingVisitor: async () => {
            if (outcome === 'challenge-error') throw new Error('Verification failed');
            return 'sample-verification-token';
          },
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
          fetch: async (url, request) => {
            sent.push({ url, method: request.method, body: JSON.parse(request.body) });
            return {
              ok: outcome !== 'http-error',
              json: async () => saved
                ? { status: 'ok', row: 2, backupSent: outcome === 'saved' }
                : {
                  status: 'error',
                  reason: outcome === 'verification-rejected' ? 'verification' : undefined,
                  code: { 'sheet-write': 'SHEET-WRITE', 'unrecognized-code': 'private-server-detail' }[outcome]
                }
            };
          }
        });
        vm.runInContext([endpoint, translations, 'let submissionId, submissionFingerprint;', handler].join('\n'), sandbox);
        await sandbox.handleSubmit({ preventDefault() {} });
        assert.equal(sent.length, outcome === 'challenge-error' ? 0 : 1);
        if (sent.length) {
          assert.match(sent[0].url, /^https:\/\/script\.google\.com\//);
          assert.equal(sent[0].method, 'POST');
          assert.equal(sent[0].body.selectedPlan, 'growth');
          assert.equal(sent[0].body.turnstileToken, 'sample-verification-token');
          assert.deepEqual(sent[0].body.botConfig, botConfig);
        }
        assert.equal(elements['success-msg'].style.display, saved ? 'block' : 'none');
        assert.equal(elements['btn-submit'].disabled, saved);
        assert.equal(elements['download-answers'].hidden, outcome === 'saved');
        if (!saved) {
          elements['download-answers'].onclick();
          assert.equal(downloads[0].selectedPlan, 'growth');
          assert.deepEqual(downloads[0].botConfig, botConfig);
          assert.equal(downloads[0].turnstileToken, undefined);
        }
        const error = elements['submission-error'];
        assert.equal(error.hidden, saved);
        if (!saved) {
          const expectedKey = {
            'challenge-error': 'verificationError',
            'verification-rejected': 'verificationRejected'
          }[outcome] || 'submitError';
          assert.equal(error.dataset.message, expectedKey);
          const expectedCode = {
            'http-error': 'GOOGLE-REQUEST',
            'challenge-error': 'BROWSER-CHECK',
            'verification-rejected': 'TOKEN-REJECTED',
            'sheet-write': 'SHEET-WRITE'
          }[outcome] || 'GOOGLE-REPLY';
          assert.equal(error.textContent, vm.runInContext(`T.${lang}.${expectedKey}`, sandbox) + ` (${expectedCode})`);
          assert.ok(error.textContent);
        }
      }
    }
  });
}
