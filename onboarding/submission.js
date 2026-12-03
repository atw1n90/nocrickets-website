const ONBOARDING_SITE_KEY = '0x4AAAAAAGda7vSIi4EfTC2P';

function verifyOnboardingVisitor(language) {
  const turnstile = window.turnstile;
  if (!turnstile) return Promise.reject(new Error('Verification unavailable'));

  let widgetId;
  let timer;
  return new Promise((resolve, reject) => {
    const fail = () => reject(new Error('Verification failed'));
    timer = setTimeout(fail, 120000);
    widgetId = turnstile.render('#onboarding-verification', {
      sitekey: ONBOARDING_SITE_KEY,
      action: 'onboarding',
      language,
      appearance: 'interaction-only',
      callback: resolve,
      'error-callback': fail,
      'expired-callback': fail,
      'timeout-callback': fail,
      retry: 'never'
    });
  }).finally(() => {
    clearTimeout(timer);
    if (widgetId !== undefined) turnstile.remove(widgetId);
  });
}

function downloadOnboardingAnswers(answers) {
  const blob = new Blob([JSON.stringify(answers, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const link = document.createElement('a');
  link.href = url;
  link.download = 'nocrickets_onboarding_answers.json';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
