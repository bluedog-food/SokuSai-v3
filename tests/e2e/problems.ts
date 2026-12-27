import type { Page } from '@playwright/test';

/** CSP違反とスクリプトの例外を集める */
export async function watchProblems(page: Page) {
  const problems: string[] = [];
  page.on('console', (message) => {
    // 4xxで返した入力エラーは、ブラウザが通信の失敗として記録するだけなので除く
    if (message.type() === 'error' && !message.text().startsWith('Failed to load resource')) problems.push(message.text());
  });
  page.on('pageerror', (error) => problems.push(error.message));
  await page.addInitScript(() => {
    document.addEventListener('securitypolicyviolation', (event) => {
      console.error(`CSP違反: ${event.violatedDirective} ${event.blockedURI}`);
    });
  });
  return problems;
}
