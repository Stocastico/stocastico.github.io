/* Captures the first screen of each off-site dataviz project
   (brescia-dataviz, donostia-dataviz) into drafts/thumbs/<id>.png, 16:9.

   Those pieces draw their figures in the browser, so there is no image file
   to borrow: this opens the published page at 1280×720 and photographs what a
   visitor sees first. generate-thumbs crops it to the card's frame and gives
   it the same grade as every other card. Run by hand when a piece changes —
   not deployed, not bundled:

     node tools/capture-dataviz-thumbs.mjs   (then npm run generate-thumbs) */
import { chromium } from 'playwright';

const ORIGIN = 'https://stefanomasneri.com';
const SHOTS = [
  { id: 'brescia-dataviz', path: '/brescia-dataviz/' },
  { id: 'donostia-dataviz', path: '/donostia-dataviz/' },
];

const proxy = process.env.HTTPS_PROXY ? { server: process.env.HTTPS_PROXY } : undefined;
const browser = await chromium.launch({ proxy, executablePath: process.env.CHROMIUM || undefined });
try {
  for (const s of SHOTS) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 }, deviceScaleFactor: 1, ignoreHTTPSErrors: !!proxy });
    await page.goto(ORIGIN + s.path, { waitUntil: 'networkidle', timeout: 60000 });
    await page.waitForTimeout(1500);
    await page.screenshot({ path: `drafts/thumbs/${s.id}.png` });
    console.log(`drafts/thumbs/${s.id}.png`);
    await page.close();
  }
} finally {
  await browser.close();
}
