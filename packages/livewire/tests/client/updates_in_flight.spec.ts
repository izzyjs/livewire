import { readFile } from 'node:fs/promises'
import { test } from '@japa/runner'
import { chromium } from 'playwright'

const scripts = ['livewire.js', 'livewire-updates.js']

function snapshot(starts: string, ends: string) {
  return JSON.stringify({
    data: { period: [{ starts, ends }, { s: 'arr' }] },
    memo: { id: 'schedule', name: 'schedule' },
    checksum: 'unchecked',
  })
}

test.group('Client bundle | updates in flight', () => {
  test('keeps what is changed after the request left', async ({ assert, cleanup }) => {
    const browser = await chromium.launch({ headless: true })
    cleanup(() => browser.close())
    const page = await browser.newPage()

    const attribute = snapshot('', '').replaceAll('"', '&quot;')
    await page.route('http://app.test/', (route) =>
      route.fulfill({
        contentType: 'text/html',
        body: `<div wire:id="schedule" wire:snapshot="${attribute}" wire:effects="[]"></div>
          <script src="/livewire.js" data-csrf="token" data-update-uri="/update"></script>
          <script src="/livewire-updates.js"></script>`,
      })
    )
    for (const name of scripts) {
      const script = await readFile(new URL(`../../assets/${name}`, import.meta.url), 'utf-8')
      await page.route(`http://app.test/${name}`, (route) =>
        route.fulfill({ contentType: 'text/javascript', body: script })
      )
    }

    let answer = () => {}
    const held = new Promise<void>((resolve) => (answer = resolve))
    await page.route('http://app.test/update', async (route) => {
      await held
      await route.fulfill({
        json: {
          components: [{ snapshot: snapshot('09:00', '17:00'), effects: {} }],
          assets: [],
        },
      })
    })
    await page.goto('http://app.test/')
    await page.waitForFunction('window.Livewire?.find("schedule")')

    // Both keys of the object change, so the client sends the object as a whole
    const sent = page.waitForRequest('http://app.test/update')
    await page.evaluate(`
      const wire = window.Livewire.find('schedule')
      wire.period.starts = '09:00'
      wire.period.ends = '17:00'
      window.answered = wire.$refresh()
      null
    `)
    await sent
    await page.evaluate(`window.Livewire.find('schedule').period.ends = '18:00'`)
    answer()
    await page.evaluate('window.answered')

    assert.equal(await page.evaluate(`window.Livewire.find('schedule').period.ends`), '18:00')
  }).timeout(20_000)
})
