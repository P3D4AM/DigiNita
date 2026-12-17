/* Render edu-pdfs HTML files to PDF (720x1020px pages, local Vazirmatn fonts) */
/* eslint-disable @typescript-eslint/no-require-imports */
const { chromium } = require('playwright');
const path = require('path');

const jobs = process.argv.slice(2); // html file basenames, e.g. pdf3-tech
if (!jobs.length) { console.error('usage: node render-pdf.js <name> [name2...]'); process.exit(1); }

(async () => {
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 720, height: 1020 } });

  for (const name of jobs) {
    const html = path.join(__dirname, 'edu-pdfs', `${name}.html`);
    const out  = path.join(__dirname, 'edu-pdfs', `${name}.pdf`);
    await page.goto('file://' + html, { waitUntil: 'networkidle' });
    await page.evaluate(() => document.fonts.ready);
    await page.waitForTimeout(400);
    await page.pdf({
      path: out,
      width: '720px',
      height: '1020px',
      printBackground: true,
      margin: { top: 0, right: 0, bottom: 0, left: 0 },
    });
    console.log('rendered:', out);
  }

  await browser.close();
})().catch(e => { console.error(e); process.exit(1); });
