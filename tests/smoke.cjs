// Visual smoke test: open each page, wait for the GLB, save screenshots, report console errors.
const { chromium } = require('playwright-core')
const fs = require('fs')
const path = require('path')
const OUT = path.resolve(__dirname, '..', '..', 'reports', 'shots')
fs.mkdirSync(OUT, { recursive: true })
const BASE = process.env.APP_URL || 'http://127.0.0.1:7327'

async function main() {
  const browser = await chromium.launch({ executablePath: 'C:/Program Files/Google/Chrome/Application/chrome.exe', headless: true, args: ['--use-angle=d3d11', '--enable-webgl', '--ignore-gpu-blocklist', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--autoplay-policy=no-user-gesture-required'] })
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, deviceScaleFactor: 1 })
  const page = await ctx.newPage()
  const errors = []
  page.on('console', (m) => { if (m.type() === 'error') { errors.push('console: ' + m.text()); console.log('ERR>', m.text().slice(0, 300)) } })
  page.on('pageerror', (e) => { errors.push('pageerror: ' + e.message); console.log('PAGEERR>', e.message.slice(0, 300)) })
  const steps = (process.argv[2] || 'all').split(',')
  const shot = async (n) => { await page.screenshot({ path: path.join(OUT, n + '.png') }); console.log('shot', n) }

  if (steps.includes('all') || steps.includes('select')) {
    await page.goto(BASE + '/#/select', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1200)
    await shot('try-hj-loading')
    await page.waitForFunction(() => !document.querySelector('.stage-loading') && !!document.querySelector('.stage-host canvas'), null, { timeout: 60000 })
    await page.waitForTimeout(1200)
    await shot('try-hj-front')
    // side view
    await page.locator('.view-bar button', { hasText: '正侧' }).click()
    await page.waitForTimeout(1000)
    await shot('try-hj-side-G')
    // Azur
    await page.locator('.swatch', { hasText: '群青回响' }).click()
    await page.waitForTimeout(1500)
    await shot('try-hj-side-Azur')
    // M9
    await page.locator('.car-row', { hasText: '问界 M9' }).click()
    await page.waitForTimeout(600)
    await shot('try-m9-loading')
    await page.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 60000 }).catch(() => { console.log('M9 load timeout') })
    await page.waitForTimeout(1200)
    await shot('try-m9-original')
    // wrap G
    const wrapBtn = page.locator('.swatch', { hasText: '绯红终章' })
    if (await wrapBtn.count()) { await wrapBtn.first().click(); await page.waitForTimeout(1800); await shot('try-m9-wrap-G') }
    // M7
    await page.locator('.car-row', { hasText: '问界 M7' }).click()
    await page.waitForTimeout(400)
    await page.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 60000 }).catch(() => { console.log('M7 load timeout') })
    await page.waitForTimeout(800)
    const wb = page.locator('.swatch', { hasText: '绯红终章' })
    if (await wb.count()) { await wb.first().click(); await page.waitForTimeout(1600); await shot('try-m7-wrap-G') }
    console.log('car rows', await page.locator('.car-row').count(), 'wrap swatches', await page.locator('.swatch').count())
    // yu7
    await page.locator('.car-row', { hasText: '小米 YU7' }).click()
    await page.waitForFunction(() => !document.querySelector('.stage-loading'), null, { timeout: 60000 }).catch(() => { console.log('YU7 load timeout') })
    await page.waitForTimeout(800)
    await shot('try-yu7-original')
  }
  if (steps.includes('all') || steps.includes('garage')) {
    await page.goto(BASE + '/#/select?car=huajing&livery=G', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1000)
    await page.locator('.nav-items button', { hasText: '车库' }).click()
    await page.waitForTimeout(700)
    await shot('try-garage-loading')
    await page.waitForFunction(() => !document.querySelector('.garage-loading') && !!document.querySelector('.garage-stage canvas'), null, { timeout: 60000 }).catch(() => { console.log('garage timeout') })
    await page.waitForTimeout(1800)
    await shot('try-garage-walk')
    // move forward via keyboard
    await page.locator('.garage-stage').click({ position: { x: 700, y: 500 } })
    await page.keyboard.down('KeyW'); await page.waitForTimeout(800); await page.keyboard.up('KeyW')
    await page.waitForTimeout(500)
    await shot('try-garage-walk2')
    await page.keyboard.press('Escape')
    await page.locator('.garage-actions button', { hasText: '坐进主驾' }).click()
    await page.waitForTimeout(700)
    await shot('try-garage-seat-driver')
    await page.keyboard.press('Tab')
    await page.waitForTimeout(500)
    await shot('try-garage-seat-passenger')
    await page.keyboard.press('Escape')
    await page.waitForTimeout(400)
    await shot('try-garage-leave')
  }
  if (steps.includes('all') || steps.includes('drive')) {
    await page.goto(BASE + '/?car=huajing&livery=G#/drive', { waitUntil: 'domcontentloaded' })
    await page.waitForTimeout(1500)
    await shot('try-drive-loading')
    const ok = await page.waitForFunction(() => !document.querySelector('.drive-loading') && !!document.querySelector('.drive-stage canvas'), null, { timeout: 90000 }).then(() => true).catch(() => false)
    console.log('drive loaded?', ok)
    await page.waitForTimeout(1300)
    await shot('try-drive-start')
    if (ok) {
      // autopilot via P
      await page.keyboard.press('KeyP')
      await page.waitForTimeout(7000)
      await shot('try-drive-auto-7s')
      const hud = await page.evaluate(() => ({ speed: document.querySelector('.dash-speed span')?.textContent, time: document.querySelector('.dash-time span')?.textContent, hint: document.querySelector('.drive-hint')?.textContent }))
      console.log('hud after 7s', JSON.stringify(hud))
      await page.waitForTimeout(8000)
      await shot('try-drive-auto-15s')
      console.log('hud after 15s', JSON.stringify(await page.evaluate(() => ({ speed: document.querySelector('.dash-speed span')?.textContent, gear: document.querySelector('.dash-gear b')?.textContent, time: document.querySelector('.dash-time span')?.textContent }))))
      await page.keyboard.press('KeyC'); await page.waitForTimeout(1200); await shot('try-drive-hood')
      await page.keyboard.press('KeyC'); await page.waitForTimeout(1200); await shot('try-drive-cockpit')
      await page.keyboard.press('KeyP'); await page.keyboard.press('KeyR'); await page.waitForTimeout(700); await shot('try-drive-reset')
    }
  }
  fs.writeFileSync(path.join(OUT, 'console-errors-' + steps.join('-') + '.txt'), errors.join('\n') || 'NO ERRORS')
  console.log('errors:', errors.length)
  await browser.close()
}
main().catch((e) => { console.error('FAILED', e); process.exit(1) })
