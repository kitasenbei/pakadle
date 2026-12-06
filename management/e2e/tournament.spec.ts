import { type Page, expect, test } from '@playwright/test'
import { RECOVERY_KEY } from '../playwright.config'

// The main account has no password yet, so the event list asks for one each time it opens.
async function skipPasswordPrompt(page: Page) {
  await page.getByRole('dialog', { name: 'Set a password' }).getByRole('button', { name: 'Cancel' }).click()
}

async function signIn(page: Page) {
  await page.goto('/#/recover')
  await page.getByRole('textbox', { name: 'Recovery key' }).fill(RECOVERY_KEY)
  await page.getByRole('button', { name: 'Sign in' }).click()
  await skipPasswordPrompt(page)
}

test('an organizer runs a small bracket from start to finish', async ({ page }, testInfo) => {
  const eventName = `E2E Cup ${testInfo.project.name}`
  await signIn(page)

  await page.getByRole('button', { name: 'New event' }).first().click()
  const dialog = page.getByRole('dialog')
  await dialog.getByRole('textbox', { name: 'Name' }).fill(eventName)
  await dialog.getByRole('button', { name: 'Create' }).click()
  await expect(page.getByText(eventName).first()).toBeVisible()

  await page.getByRole('button', { name: 'Add participants' }).first().click()
  const adding = page.getByRole('dialog')
  for (const player of ['Neko', 'Cat', 'Horse', 'Dog']) {
    await adding.getByRole('textbox', { name: 'Name' }).fill(player)
    await adding.getByRole('textbox', { name: 'Name' }).press('Enter')
    await expect(adding.getByText(`Added ${player}`)).toBeVisible()
  }
  await adding.getByRole('button', { name: 'Done' }).click()

  await page.getByRole('button', { name: 'Generate' }).click()
  const generating = page.getByRole('alertdialog')
  await generating.getByRole('button', { name: 'Generate' }).click()
  await expect(generating).toBeHidden()
  await expect(page.getByRole('tab').first()).toBeVisible()
  await expect(page.getByText('Neko').first()).toBeVisible()

  await page.getByRole('button', { name: /^Neko/ }).first().click()
  await page.getByRole('menuitem', { name: 'Mark as winner' }).click()
  await expect(page.getByRole('button', { name: 'Status: Completed' }).first()).toBeVisible()

  await page.getByRole('button', { name: 'All events' }).click()
  await skipPasswordPrompt(page)
  await page.getByRole('button', { name: `Actions for ${eventName}` }).click()
  await page.getByRole('menuitem', { name: 'Delete' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Delete' }).click()
  await expect(page.getByText(eventName)).toHaveCount(0)
})

test('signing out asks first and returns to the sign-in screen', async ({ page }) => {
  await signIn(page)
  await page.getByRole('button', { name: 'Sign out' }).click()
  await page.getByRole('alertdialog').getByRole('button', { name: 'Sign out' }).click()
  await expect(page.getByRole('button', { name: 'Sign in' })).toBeVisible()
})
