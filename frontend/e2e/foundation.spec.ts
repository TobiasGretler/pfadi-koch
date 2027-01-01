import { test, expect, type Page, type APIRequestContext } from '@playwright/test'
import { randomUUID } from 'node:crypto'

async function confirmedAccount(page: Page, request: APIRequestContext, verifyUnconfirmed = false) {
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
  const login = async () => {
    await page.goto('/login')
    await credentials()
    await page.getByRole('button', { name: 'Anmelden' }).click()
  }
  if (verifyUnconfirmed) {
    await login()
    await expect(page.getByRole('alert')).toContainText('Anmeldung nicht möglich')
  }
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
  await expect(page.getByRole('button', { name: 'Abmelden' })).toBeVisible()
  return login
}

test('Bestätigung, Anmeldung, Lager, Menüplan und Einkauf', async ({
  page,
  request,
  browser,
  baseURL,
}, info) => {
  const readiness = await request.get('http://127.0.0.1:8000/ready')
  expect(readiness.status()).toBe(200)
  expect(await readiness.json()).toEqual({ status: 'ready' })
  const login = await confirmedAccount(page, request, true)
  const logout = page.getByRole('button', { name: 'Abmelden' })
  await logout.click()
  await expect(page).toHaveURL(/\/login$/)
  await login()
  await expect(page.getByText('Noch keine Lager.', { exact: true })).toBeVisible()
  await page.setViewportSize({ width: 360, height: 800 })
  const privacyLink = page.getByRole('link', { name: 'Datenschutz', exact: true })
  await expect
    .poll(async () => (await privacyLink.boundingBox())?.height ?? 0)
    .toBeGreaterThanOrEqual(44)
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
    await expect(page).toHaveURL(/\/camps\/\d+\/menu$/)
    await expect(page.getByRole('heading', { name: new RegExp(name) })).toBeVisible()
    await expect(page.getByRole('button', { name: 'Erste Mahlzeit planen' })).toBeVisible()
  }
  await page.goto('/')
  await expect(page.getByRole('article').filter({ hasText: 'Herbst' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'Weiterplanen: Herbst' })).toBeVisible()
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
  await page.goto('/camps')
  await page
    .getByRole('listitem')
    .filter({ hasText: 'Herbst' })
    .getByRole('link', { name: 'Lager bearbeiten' })
    .click()
  await expect(page.getByLabel('Lagername')).toHaveValue('Herbst')
  await checkWidth()
  await page.screenshot({ path: info.outputPath('camp-edit-mobile.png'), fullPage: true })
  const campNav = page.getByRole('navigation', { name: 'Lagerbereich' })
  const campMenu = campNav.getByRole('link', { name: 'Menüplan', exact: true })
  const location = page.getByLabel('Ort (optional)')
  await location.fill('Entwurf')
  await campMenu.click()
  const draftWarning = page.getByRole('dialog', { name: 'Ungespeicherte Änderungen' })
  await expect(draftWarning.getByRole('button', { name: 'Weiter bearbeiten' })).toBeFocused()
  await draftWarning.getByRole('button', { name: 'Weiter bearbeiten' }).click()
  await expect(location).toHaveValue('Entwurf')
  await campMenu.click()
  await draftWarning.getByRole('button', { name: 'Änderungen verwerfen' }).click()
  await expect(page.getByRole('heading', { name: /Herbst/ })).toBeVisible()
  const menuPath = new URL(page.url()).pathname
  await page.getByRole('button', { name: 'Erste Mahlzeit planen' }).click()
  const firstDay = page.getByRole('region', { name: /^Tag 1 ·/ })
  await expect(page.getByRole('button', { name: 'Tagesansicht' })).toHaveAttribute(
    'aria-pressed',
    'true',
  )
  await expect(page.getByRole('region', { name: /^Tag \d+ ·/ })).toHaveCount(1)
  await page.getByRole('button', { name: 'Gesamtansicht' }).click()
  await expect(page.getByRole('region', { name: /^Tag \d+ ·/ })).toHaveCount(6)
  await expect(firstDay.getByRole('button')).toHaveCount(1)
  await page.screenshot({ path: info.outputPath('menu-overview-mobile.png'), fullPage: true })
  await firstDay.getByRole('button', { name: /^Tag öffnen:/ }).click()
  await expect(firstDay.getByRole('heading', { name: /^Tag 1 ·/ })).toBeFocused()
  await firstDay.getByRole('button', { name: 'Frühstück planen' }).click()
  await firstDay
    .getByRole('combobox', { name: 'Rezept', exact: true })
    .selectOption({ label: 'Brot' })
  const mealHeadcount = firstDay.getByLabel('Anzahl Personen', { exact: true })
  await mealHeadcount.fill('20')
  const skipLink = page.getByRole('link', { name: 'Zum Inhalt' })
  await skipLink.focus()
  await page.keyboard.press('Enter')
  await expect(mealHeadcount).toHaveValue('20')
  await firstDay.getByRole('button', { name: 'Zuweisung speichern' }).click()
  await expect(firstDay.getByText('Brot', { exact: true })).toBeVisible()
  await checkWidth()
  await page.screenshot({ path: info.outputPath('menu-mobile.png'), fullPage: true })
  await firstDay.getByRole('link', { name: 'Brot', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Brot', exact: true })).toBeVisible()
  await expect(page.getByText('Geplant für 20 Personen')).toBeVisible()
  await expect(page.getByText('Mehl', { exact: true })).toBeVisible()
  await expect(page.getByRole('button', { name: 'Änderungen speichern' })).toHaveCount(0)
  await expect(page.getByText('Gluten', { exact: true })).toBeVisible()
  await expect(page.getByText('Vegetarisch', { exact: true })).toBeVisible()
  await checkWidth()
  await page.screenshot({ path: info.outputPath('recipe-mobile.png'), fullPage: true })
  await page.getByRole('link', { name: 'Zur Mahlzeit' }).click()
  await expect(page).toHaveURL(/\?day=1&meal=breakfast$/)
  await expect(firstDay.getByRole('link', { name: 'Brot', exact: true })).toBeVisible()
  await campNav.getByRole('link', { name: 'Einkaufsliste', exact: true }).click()
  await page.getByRole('button', { name: 'Einkaufsliste generieren' }).click()
  await expect(page.getByText('Mehl', { exact: true })).toBeVisible()
  await expect(page.getByText('1000 g', { exact: true })).toBeVisible()
  await expect(page.getByText('Backwaren', { exact: true })).toBeVisible()
  await checkWidth()
  await page.screenshot({ path: info.outputPath('shopping-mobile.png'), fullPage: true })
  const editQuantities = page.getByRole('button', { name: 'Mengen bearbeiten' })
  const saveQuantities = page.getByRole('button', { name: 'Mengen speichern' })
  const override = page.getByRole('textbox', { name: 'Manuelle Menge für Mehl (g)' })
  await expect(editQuantities).toHaveCount(1)
  await expect
    .poll(async () => (await editQuantities.boundingBox())?.height ?? 0)
    .toBeGreaterThanOrEqual(44)
  await editQuantities.focus()
  await page.keyboard.press('Enter')
  await expect(override).toBeFocused()
  await page.keyboard.type('1200')
  await checkWidth()
  await page.screenshot({ path: info.outputPath('shopping-edit-mobile.png'), fullPage: true })
  await saveQuantities.focus()
  await page.keyboard.press('Enter')
  await expect(page.getByText('1200 g', { exact: true })).toBeVisible()
  await expect(editQuantities).toBeFocused()
  await page.reload()
  await expect(page.getByText('1200 g', { exact: true })).toBeVisible()
  await editQuantities.click()
  await override.clear()
  await saveQuantities.click()
  await expect(editQuantities).toBeFocused()
  await expect(page.getByText('1000 g', { exact: true })).toBeVisible()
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
  await checkWidth()
  await page.screenshot({ path: info.outputPath('recipe-edit-mobile.png'), fullPage: true })
  const olderEditor = await page.context().newPage()
  try {
    await olderEditor.goto(page.url())
    await expect(olderEditor.getByLabel('Menge')).toHaveValue(/^500(?:\.0+)?$/)
    await page.getByLabel('Menge').fill('750')
    await page.getByRole('button', { name: 'Änderungen speichern' }).click()
    await expect(page.getByRole('heading', { name: 'Deine Rezepte' })).toBeVisible()
    await olderEditor.getByLabel('Menge').fill('850')
    await olderEditor.getByRole('button', { name: 'Änderungen speichern' }).click()
    await expect(
      olderEditor.getByRole('alert').filter({ hasText: /Rezept.*geändert/ }),
    ).toBeVisible()
    await expect(olderEditor.getByLabel('Menge')).toHaveValue('850')
  } finally {
    await olderEditor.close()
  }
  await page.getByRole('button', { name: 'Brot löschen' }).click()
  const confirmation = page.getByRole('dialog')
  await confirmation.getByRole('button', { name: 'Rezept löschen', exact: true }).click()
  await expect(confirmation.getByText(/Entferne zuerst alle Zuweisungen/)).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(confirmation).not.toBeVisible()
  await page.goto(shoppingPath)
  await expect(page.getByText('Veraltet – Aktualisierung nötig.')).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Mengen der zuletzt gespeicherten Version' }),
  ).toBeVisible()
  const stalePreviewAction = page.getByRole('button', { name: 'Neugenerierung prüfen' })
  await expect(stalePreviewAction).toBeInViewport()
  await stalePreviewAction.click()
  await expect(page.getByRole('heading', { name: 'Vorschau der Neugenerierung' })).toBeVisible()
  await expect(
    page.getByRole('heading', { name: 'Änderungen der berechneten Mengen' }),
  ).toBeVisible()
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
  await expect(page.getByText(/Speicherstatus der Neugenerierung ist unklar/)).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Vorschau der Neugenerierung' })).not.toBeVisible()
  await expect(page.getByText('1000 g', { exact: true })).toBeVisible()
  await page.getByRole('button', { name: /Vorschau laden|Neugenerierung prüfen/ }).click()
  await page.getByRole('button', { name: 'Neugenerierung speichern' }).click()
  await expect(page.getByRole('heading', { name: 'Vorschau der Neugenerierung' })).not.toBeVisible()
  await page.reload()
  await expect(page.getByText('1500 g', { exact: true })).toBeVisible()
  await logout.click()
  await expect(page).toHaveURL(/\/login$/)
  await page.goto('/recipes')
  await expect(page).toHaveURL(/\/login$/)
  const signIn = page.getByRole('button', { name: 'Anmelden', exact: true })
  await expect
    .poll(async () => (await signIn.boundingBox())?.height ?? 0)
    .toBeGreaterThanOrEqual(44)
  await expect(signIn).toBeInViewport()
  await expect(page.getByRole('link', { name: 'Konto erstellen' })).toBeInViewport()
  const heading = page.getByRole('heading', { name: 'Lagerküche planen', level: 1 })
  await page.evaluate(() => document.fonts.ready)
  const computed = await heading.evaluate((element) => {
    const ratio = (node: Element) => {
      const { fontSize, lineHeight } = getComputedStyle(node)
      return parseFloat(lineHeight) / parseFloat(fontSize)
    }
    return {
      heading: ratio(element),
      body: ratio(element.closest('main')!.querySelector('form label')!),
      font: getComputedStyle(element).fontFamily,
      tracking: parseFloat(getComputedStyle(element).letterSpacing),
    }
  })
  expect(computed.heading).toBeCloseTo(1.2)
  expect(computed.body).toBeCloseTo(1.65)
  expect(computed.tracking).toBeLessThan(0)
  expect(computed.font).toContain('Libre Baskerville')
  expect(await page.evaluate(() => document.fonts.check('700 24px "Libre Baskerville"'))).toBe(true)
  await page.screenshot({ path: info.outputPath('login-mobile.png'), fullPage: true })
  await login()
  await expect(logout).toBeVisible()
  await page.setViewportSize({ width: 1280, height: 900 })
  await page.goto('/')
  await expect(page.getByRole('heading', { name: 'Lagerküche' })).toBeVisible()
  await page.screenshot({ path: info.outputPath('dashboard-desktop.png'), fullPage: true })
  await page.keyboard.press('Tab')
  await expect(page.getByRole('link', { name: 'Zum Inhalt' })).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.getByRole('main')).toBeFocused()
  await page.goto('/camps')
  await expect(page.getByRole('heading', { name: 'Herbst', exact: true })).toBeVisible()
  await page.goto(shoppingPath)
  await expect(page.getByText('1500 g', { exact: true })).toBeVisible()

  const privateWindow = await browser.newContext({ baseURL })
  try {
    const other = await privateWindow.newPage()
    await confirmedAccount(other, request)
    await other.goto('/camps')
    await expect(other.getByText(/Noch keine Lager vorhanden/)).toBeVisible()
    await other.goto('/recipes')
    await expect(other.getByText(/Noch keine Rezepte vorhanden/)).toBeVisible()
    const [foreignMenu] = await Promise.all([
      other.waitForResponse(
        (response) => new URL(response.url()).pathname === `/api/v1${menuPath}`,
      ),
      other.goto(menuPath),
    ])
    expect(foreignMenu.status()).toBe(404)
    await expect(other.getByRole('heading', { name: 'Menüplan nicht verfügbar' })).toBeVisible()
    await other.goto(shoppingPath)
    await expect(other.getByRole('alert')).toContainText('Dieses Lager wurde nicht gefunden.')
    await other.goto('/shopping-lists')
    await expect(other.getByText('Noch keine Einkaufslisten vorhanden.')).toBeVisible()
  } finally {
    await privateWindow.close()
  }
  await page.getByRole('link', { name: 'Datenschutz', exact: true }).click()
  await expect(page.getByRole('heading', { name: 'Datenschutz' })).toBeVisible()
  await expect(page.getByRole('link', { name: 'kontakt@example.test' })).toHaveAttribute(
    'href',
    'mailto:kontakt@example.test',
  )
})
