import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Bestätigung, Anmeldung, Lager, Menüplan und Einkauf', async ({ page, request }, info) => {
  const email = `pfadi-${randomUUID()}@example.test`
  const password = randomUUID()
  const credentials = async () => {
    await page.getByLabel('E-Mail').fill(email)
    await page.getByLabel('Passwort', { exact: true }).fill(password)
  }
  await page.goto('/register')
  await credentials()
  await page.getByLabel('Passwort bestätigen').fill(password)
  await page.getByRole('button', { name: 'Registrieren' }).click()
  await expect(page.getByText(/Bestätigungslink/)).toBeVisible()
  await page.goto('/login')
  await credentials()
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByRole('alert')).toContainText('Anmeldung nicht möglich')
  const mailbox = 'http://127.0.0.1:8025/api/v1'
  let id: string | undefined
  await expect
    .poll(async () => {
      const { messages } = await (await request.get(`${mailbox}/messages`)).json()
      id = messages.find((m: { To: { Address: string }[] }) =>
        m.To.some((to) => to.Address === email),
      )?.ID
      return id
    })
    .toBeTruthy()
  const { HTML } = await (await request.get(`${mailbox}/message/${id}`)).json()
  const link = new URL(HTML.match(/href="([^"]+)"/)[1].replaceAll('&amp;', '&'))
  expect(link.origin).toBe('http://127.0.0.1:54321')
  await page.goto(link.href)
  const logout = page.getByRole('button', { name: 'Abmelden' })
  await logout.click()
  await credentials()
  await page.getByRole('button', { name: 'Anmelden' }).click()
  await expect(page.getByText('Hier ist noch Platz für Abenteuer.')).toBeVisible()
  await page.setViewportSize({ width: 360, height: 800 })
  const checkWidth = async () =>
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(360)
  await page.getByRole('link', { name: 'Einkaufslisten' }).click()
  await expect(page.getByRole('heading', { name: 'Deine Einkaufslisten' })).toBeVisible()
  await checkWidth()
  for (const name of ['Winter', 'Frühling', 'Sommer', 'Herbst']) {
    await page.goto('/camps/new')
    await page.getByLabel('Lagername').fill(name)
    await checkWidth()
    await page.getByLabel('Startdatum').fill('2027-07-02')
    await page.getByLabel('Enddatum').fill('2027-07-07')
    await page.getByRole('button', { name: 'Lager erstellen' }).click()
    await expect(page.getByText(name, { exact: true })).toBeVisible()
  }
  await page.goto('/')
  await expect(page.getByRole('article').filter({ hasText: 'Herbst' })).toBeVisible()
  await expect(page.getByText('Winter', { exact: true })).toHaveCount(0)
  await expect(page.getByRole('heading', { name: /example\.test/ })).toHaveCount(0)
  await expect(page.getByText('02.07.2027 – 07.07.2027 · 1 Person', { exact: true })).toHaveCount(3)
  await checkWidth()
  await page.screenshot({ path: info.outputPath('dashboard.png'), fullPage: true })
  for (const title of ['Brot', 'Zopf']) {
    await page.goto('/recipes/new')
    await page.getByLabel('Titel').fill(title)
    await checkWidth()
    if (title === 'Brot') {
      await page.getByRole('combobox', { name: 'Mahlzeit', exact: true }).selectOption('breakfast')
      await page.getByLabel('Name', { exact: true }).fill('Mehl')
      await page.getByLabel('Kategorie', { exact: true }).fill('Backwaren')
      await page.getByLabel('Gluten', { exact: true }).check()
      await page.getByLabel('Vegetarisch', { exact: true }).check()
    } else {
      await page.getByRole('combobox', { name: 'Zutat', exact: true }).fill('meh')
      await page.getByRole('option', { name: 'Mehl' }).click()
    }
    await page.getByLabel('Menge').fill('500')
    await page.getByRole('button', { name: 'Rezept erstellen' }).click()
    await expect(page.getByText(title, { exact: true })).toBeVisible()
  }
  await page.getByRole('link', { name: 'Menüplan', exact: true }).click()
  await page.getByRole('link', { name: /Herbst/ }).click()
  await expect(page.getByRole('heading', { name: /Herbst/ })).toBeVisible()
  await page.getByRole('button', { name: 'Menüplan erstellen' }).click()
  const firstDay = page.getByRole('region', { name: /^Tag 1 ·/ })
  await firstDay.getByRole('button', { name: 'Frühstück planen' }).click()
  await firstDay
    .getByRole('combobox', { name: 'Rezept', exact: true })
    .selectOption({ label: 'Brot' })
  await firstDay.getByLabel('Anzahl Personen', { exact: true }).fill('20')
  await firstDay.getByRole('button', { name: 'Zuweisung speichern' }).click()
  await expect(firstDay.getByText('Brot', { exact: true })).toBeVisible()
  await checkWidth()
  await page.screenshot({ path: info.outputPath('menu-mobile.png'), fullPage: true })
  await page.getByRole('link', { name: 'Einkaufsliste öffnen' }).click()
  await page.getByRole('button', { name: 'Einkaufsliste generieren' }).click()
  await expect(page.getByText('Mehl', { exact: true })).toBeVisible()
  await expect(page.getByText('1000 g', { exact: true })).toBeVisible()
  await expect(page.getByText('Backwaren', { exact: true })).toBeVisible()
  await checkWidth()
  await page.screenshot({ path: info.outputPath('shopping-mobile.png'), fullPage: true })
  const shoppingPath = new URL(page.url()).pathname + new URL(page.url()).search
  await page.getByRole('link', { name: 'Rezepte', exact: true }).click()
  await Promise.all([
    page.waitForResponse((response) => {
      const url = new URL(response.url())
      return (
        url.pathname === '/api/v1/recipes' && url.searchParams.get('q') === 'brot' && response.ok()
      )
    }),
    page.getByRole('searchbox', { name: 'Nach Titel suchen' }).fill('brot'),
  ])
  await expect(page.getByRole('heading', { name: 'Brot', exact: true })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Zopf', exact: true })).toHaveCount(0)
  await page.getByRole('link', { name: 'Brot bearbeiten' }).click()
  await expect(page.getByLabel('Gluten', { exact: true })).toBeChecked()
  await expect(page.getByLabel('Vegetarisch', { exact: true })).toBeChecked()
  await page.getByLabel('Menge').fill('750')
  await page.getByRole('button', { name: 'Änderungen speichern' }).click()
  await page.getByRole('button', { name: 'Brot löschen' }).click()
  const confirmation = page.getByRole('dialog')
  await confirmation.getByRole('button', { name: 'Rezept löschen', exact: true }).click()
  await expect(confirmation.getByText(/Entferne zuerst alle Zuweisungen/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirmation).not.toBeVisible()
  await page.goto(shoppingPath)
  await page.getByRole('button', { name: 'Neugenerierung prüfen' }).click()
  await expect(page.getByRole('heading', { name: 'Vorschau der Neugenerierung' })).toBeVisible()
  await page.route(
    '**/shopping-lists/camps/*/generate',
    (route) =>
      route.fulfill({
        status: 500,
        json: { detail: 'Test: vorübergehend nicht verfügbar' },
        headers: { 'access-control-allow-origin': '*' },
      }),
    { times: 1 },
  )
  await page.getByRole('button', { name: 'Neugenerierung speichern' }).click()
  await expect(page.getByText(/Die Neugenerierung konnte nicht gespeichert werden/)).toBeVisible()
  await expect(page.getByText('1000 g', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'Neugenerierung speichern' }).click()
  await expect(page.getByRole('heading', { name: 'Vorschau der Neugenerierung' })).not.toBeVisible()
  await page.reload()
  await expect(page.getByText('1500 g', { exact: true })).toBeVisible()
  await logout.click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/recipes')
  await expect(page).toHaveURL(/\/login$/)
  await page.getByRole('link', { name: 'Datenschutz', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Datenschutz' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'kontakt@example.test' })).toHaveAttribute(
    'href',
    'mailto:kontakt@example.test',
  )
})
