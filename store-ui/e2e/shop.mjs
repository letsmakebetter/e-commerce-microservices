// Shops in a real browser against the running platform (docker compose up):
// search, product, cart, new account, declined card, payment, order list, cancel.
//
//   npm ci && npx playwright install chromium && npm test
import { chromium } from 'playwright'

const STORE_URL = process.env.STORE_URL ?? 'http://localhost:3000'

const browser = await chromium.launch()
const page = await browser.newPage()
page.setDefaultTimeout(20000)
const pageErrors = []
page.on('pageerror', (err) => pageErrors.push(err))

const step = async (name, run) => {
    await run()
    console.log('ok', name)
}
const button = (name) => page.getByRole('button', { name })

try {
    await page.goto(STORE_URL)
    await step('the home page shows the deals of the Product Service', () =>
        page.getByText('Evening Platform Pumps').first().waitFor())

    await step('the search box finds a product', async () => {
        await page.getByRole('textbox', { name: 'search' }).fill('slippers')
        await page.keyboard.press('Enter')
        await page.getByText('Memory Foam House Slippers').click()
        await page.waitForURL('**/product/sku3101')
    })

    await step('a guest can fill a cart', async () => {
        await button('Add to Cart').click()
        await page.getByText('Total: $ 29.50').waitFor()
        await button('increase quantity').click()
        await page.getByText('Total: $ 59.00').waitFor()
        await page.reload()
        await page.getByText('Total: $ 59.00').waitFor()
    })

    await step('checkout asks for an account and keeps the cart', async () => {
        await button('Checkout').click()
        await button('I am new here').click()
        await page.getByLabel('Name').fill('Browser Test')
        await page.getByLabel('Mobile').fill('+905550000002')
        await page.getByLabel('E-mail').fill(`browser-${Date.now()}@example.com`)
        await page.getByLabel('Password').fill('test-password-123')
        await button('Create account').click()
        await page.getByText('2 x Memory Foam House Slippers').waitFor()
    })

    await step('a declined card is reported and the cart stays', async () => {
        await page.getByLabel('Test card that is declined').check()
        await button('Pay and place order').click()
        await page.getByText('Your card was declined.').waitFor()
    })

    await step('the order is paid', async () => {
        await page.getByLabel('Test Visa').check()
        await button('Pay and place order').click()
        await page.getByText('Thank you! Your order is paid.').waitFor()
        await page.getByText('Total: $ 59.00').waitFor()
    })

    await step('the order can be seen and cancelled', async () => {
        await button('My orders').click()
        await page.getByText('Paid', { exact: true }).waitFor()
        await button('Cancel and refund').click()
        await page.getByText('Cancelled', { exact: true }).waitFor()
    })

    await step('the cart is empty after the order', async () => {
        await button('shopping cart').click()
        await page.getByText('Your cart is empty.').waitFor()
    })

    if (pageErrors.length > 0) {
        throw new Error('errors on the page: ' + pageErrors.join('; '))
    }
} catch (err) {
    console.error('page at the time of the failure:', page.url())
    console.error((await page.locator('body').innerText()).slice(0, 1500))
    throw err
} finally {
    await browser.close()
}
