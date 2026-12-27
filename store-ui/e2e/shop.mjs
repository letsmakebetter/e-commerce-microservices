// Shops in a real browser against the running platform (docker compose up):
// search, deal price, product, cart, new account, declined card, payment, order list,
// invoice, notifications, cancel.
//
//   npm ci && npx playwright install chromium && npm test
import { chromium } from 'playwright'

const STORE_URL = process.env.STORE_URL ?? 'http://localhost:3000'

const browser = await chromium.launch()
// The certificate of https://localhost:3443 is made by the container itself.
const page = await browser.newPage({ ignoreHTTPSErrors: true })
page.setDefaultTimeout(20000)
const email = `browser-${Date.now()}@example.com`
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

    await step('a product on offer is sold for its deal price', async () => {
        await page.goto(`${STORE_URL}/product/sku2441`)
        await page.getByText('$ 109.49').waitFor()
        await page.getByText('$ 145.99').waitFor()
    })

    await step('the search box finds a product', async () => {
        await page.getByRole('textbox', { name: 'search' }).fill('slippers')
        await page.keyboard.press('Enter')
        await page.getByText('$ 22.13').waitFor()
        await page.getByText('Memory Foam House Slippers').click()
        await page.waitForURL('**/product/sku3101')
    })

    await step('a guest can fill a cart', async () => {
        await button('Add to Cart').click()
        await page.getByText('Total: $ 22.13').waitFor()
        await button('increase quantity').click()
        await page.getByText('Total: $ 44.26').waitFor()
        await page.reload()
        await page.getByText('Total: $ 44.26').waitFor()
    })

    await step('checkout asks for an account and keeps the cart', async () => {
        await button('Checkout').click()
        await button('I am new here').click()
        await page.getByLabel('Name').fill('Browser Test')
        await page.getByLabel('Mobile').fill('+905550000002')
        await page.getByLabel('E-mail').fill(email)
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
        await page.getByText('Total: $ 44.26').waitFor()
    })

    await step('the order has an invoice', async () => {
        await button('My orders').click()
        await button('Invoice').click()
        await page.getByText(/^INV-\d{4}-\d{6}$/).waitFor()
        await page.getByText(email).waitFor()
        await page.getByText('Total: $ 44.26').waitFor()
    })

    await step('the customer is notified about the order', async () => {
        // The event goes through RabbitMQ, so it can arrive a moment later.
        for (let attempt = 1; ; attempt += 1) {
            await page.goto(`${STORE_URL}/notifications`)
            try {
                await page.getByText('Your order is paid. Total: 44.26 USD.').waitFor({ timeout: 3000 })
                return
            } catch (err) {
                if (attempt === 5) throw err
            }
        }
    })

    await step('the order can be seen and cancelled', async () => {
        await page.goto(`${STORE_URL}/orders`)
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
