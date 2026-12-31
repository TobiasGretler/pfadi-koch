import { test, expect } from '@playwright/test'
import { randomUUID } from 'node:crypto'

test('Bestätigung, Anmeldung, Lager, Zutatenkatalog und Abmeldung', async ({
  page,
  request,
}, info) => {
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
    if (title === 'Brot') await page.getByLabel('Name', { exact: true }).fill('Mehl')
    else {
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
