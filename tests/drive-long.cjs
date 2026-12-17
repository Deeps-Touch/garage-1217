// Long run: autopilot should drive at least one full lap without getting stuck.
const { chromium } = require('playwright-core')
const fs = require('fs')
const path = require('path')
const OUT = path.resolve(__dirname, '..', '..', 'reports', 'shots')
const BASE = process.env.APP_URL || 'http://127.0.0.1:7327'
const runMs = +(process.argv[2] || 150000)
async function main() {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] })
  const page = await (await browser.newContext({ viewport: { width: 1440, height: 900 } })).newPage()
  const errs = []
  page.on('pageerror', (e) => { errs.push(e.message); console.log('PAGEERR', e.message.slice(0, 200)) })
  page.on('console', (m) => { if (m.type() === 'error') { errs.push(m.text()); console.log('ERR', m.text().slice(0, 200)) } })
  await page.goto(BASE + '/?car=huajing&livery=G#/drive', { waitUntil: 'domcontentloaded' })
  const ok = await page.waitForFunction(() => !document.querySelector('.drive-loading') && !!document.querySelector('.drive-stage canvas'), null, { timeout: 90000 }).then(() => true).catch(() => false)
  console.log('loaded', ok)
  if (!ok) { await page.screenshot({ path: path.join(OUT, 'long-fail.png') }); console.log(await page.locator('.drive-loading').textContent().catch(() => '')); await browser.close(); process.exit(2) }
  await page.waitForTimeout(800)
  // manual smoke: press W for 2.5s, read speed, then R reset
  await page.keyboard.down('KeyW'); await page.waitForTimeout(2500); await page.keyboard.up('KeyW')
  const manual = await page.evaluate(() => ({ speed: document.querySelector('.dash-speed span')?.textContent, gear: document.querySelector('.dash-gear b')?.textContent }))
  console.log('manual W 2.5s:', JSON.stringify(manual))
  await page.keyboard.press('KeyR'); await page.waitForTimeout(500)
  await page.keyboard.press('KeyP')
  const t0 = Date.now(); let shots = 0
  while (Date.now() - t0 < runMs) {
    await page.waitForTimeout(5000)
    const d = await page.evaluate(() => ({
      speed: document.querySelector('.dash-speed span')?.textContent,
      gear: document.querySelector('.dash-gear b')?.textContent,
      time: document.querySelector('.dash-time span')?.textContent,
      prog: document.querySelector('.map-progress > div')?.style.width,
      laps: document.querySelector('.drive-laps')?.textContent,
      hint: document.querySelector('.drive-hint')?.textContent,
    }))
    const el = ((Date.now() - t0) / 1000).toFixed(0)
    console.log('t+' + el + 's', JSON.stringify(d))
    if (shots < 10 && (Date.now() - t0) >= shots * 10000 + 8000) { await page.screenshot({ path: path.join(OUT, 'long-' + String(shots).padStart(2, '0') + '.png') }); shots++ }
    if (d.laps && /完成 [1-9]/.test(d.laps)) { await page.screenshot({ path: path.join(OUT, 'long-lap-done.png') }); console.log('LAP DONE at', el, 's'); break }
  }
  await page.screenshot({ path: path.join(OUT, 'long-end.png') })
  fs.writeFileSync(path.join(OUT, 'long-run-errors.txt'), errs.join('\n') || 'NO ERRORS')
  console.log('errors', errs.length)
  await browser.close()
}
main().catch((e) => { console.error(e); process.exit(1) })
