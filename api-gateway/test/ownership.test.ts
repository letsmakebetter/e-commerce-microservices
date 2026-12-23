import express from 'express'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import request from 'supertest'
import { createApp } from '../src/app'
import { accessToken, FakeService, startFakeService, testConfig } from './helpers'

let cart: FakeService
let orders: FakeService
let orderStore: Server

beforeAll(async () => {
    ;[cart, orders] = await Promise.all([startFakeService('cart'), startFakeService('orders')])
    // An Order Service that knows one order of user 7.
    const store = express()
    store.get('/orders/order-1', (_req, res) => void res.json({ id: 'order-1', customerId: 'user-7' }))
    store.post('/orders/order-1/cancel', (_req, res) => void res.json({ id: 'order-1', status: 'CANCELLED' }))
    store.use((_req, res) => void res.status(404).json({}))
    await new Promise<void>((resolve) => {
        orderStore = store.listen(0, () => resolve())
    })
})

afterAll(async () => {
    await Promise.all([cart.close(), orders.close(), new Promise((done) => orderStore.close(done))])
})

const app = (ordersUrl = orders.url) =>
    createApp(testConfig({ services: { users: cart.url, products: cart.url, cart: cart.url, orders: ordersUrl } }))
const storeApp = () => app(`http://127.0.0.1:${(orderStore.address() as AddressInfo).port}`)
const bearer = (userId: number) => `Bearer ${accessToken(userId)}`

describe('carts', () => {
    test('a guest cart needs no account', async () => {
        const read = await request(app()).get('/api/v1/cart/guest-1')
        expect(read.body).toMatchObject({ service: 'cart', path: '/cart/guest-1' })
        const saved = await request(app()).post('/api/v1/cart').send({ customerId: 'guest-1', items: [] })
        expect(saved.body).toMatchObject({ service: 'cart', path: '/cart', body: { customerId: 'guest-1', items: [] } })
    })

    test('the cart of an account is only for its owner', async () => {
        const mine = await request(app()).get('/api/v1/cart/user-7').set('Authorization', bearer(7))
        expect(mine.body).toMatchObject({ service: 'cart', path: '/cart/user-7' })
        expect((await request(app()).get('/api/v1/cart/user-7')).status).toBe(401)
        expect((await request(app()).delete('/api/v1/cart/user-7').set('Authorization', bearer(8))).status).toBe(403)
        const save = await request(app()).post('/api/v1/cart').set('Authorization', bearer(8)).send({ customerId: 'user-7' })
        expect(save.status).toBe(403)
        expect(save.body.error.code).toBe('FORBIDDEN')
    })

    test.each(['/api/v1/cart/%75ser-7', '/api/v1/cart/user-7/', '/api/v1/cart/USER-7'])(
        'another way to write the path does not help: %s',
        async (path) => {
            expect((await request(app()).get(path)).status).toBe(401)
        },
    )

    test.each(['/api/v1/cart//user-7', '/api/v1/cart/x;/user-7', '/api/v1/cart/%2Fuser-7', '/api/v1/cart/%zz'])(
        'an ambiguous path is refused: %s',
        async (path) => {
            expect((await request(app()).get(path)).status).toBe(400)
        },
    )

    test('another JSON content type does not skip the check', async () => {
        const res = await request(app())
            .post('/api/v1/cart')
            .set('Content-Type', 'application/vnd.cart+json')
            .send('{"customerId":"user-7"}')
        expect(res.status).toBe(401)
    })

    test('the list of every cart and broken JSON are refused', async () => {
        expect((await request(app()).get('/api/v1/cart')).status).toBe(403)
        const broken = await request(app()).post('/api/v1/cart').set('Content-Type', 'application/json').send('{"a":')
        expect(broken.status).toBe(400)
        expect(broken.body.error.code).toBe('VALIDATION_ERROR')
    })
})

describe('orders', () => {
    test('orders need a token', async () => {
        expect((await request(app()).get('/api/v1/orders')).status).toBe(401)
        expect((await request(app()).post('/api/v1/orders').send({})).status).toBe(401)
    })

    test('an order is placed as the signed-in user', async () => {
        const res = await request(app())
            .post('/api/v1/orders')
            .set('Authorization', bearer(7))
            .send({ customerId: 'user-8', items: [{ sku: 'sku2441', quantity: 1 }] })
        expect(res.body).toMatchObject({
            service: 'orders',
            path: '/orders',
            body: { customerId: 'user-7', items: [{ sku: 'sku2441', quantity: 1 }] },
        })
    })

    test('the list only holds own orders', async () => {
        const res = await request(app()).get('/api/v1/orders?customerId=user-8').set('Authorization', bearer(7))
        expect(res.body).toMatchObject({ service: 'orders', path: '/orders?customerId=user-7' })
    })

    test('reading and cancelling work for the owner and are hidden from others', async () => {
        const mine = await request(storeApp()).get('/api/v1/orders/order-1').set('Authorization', bearer(7))
        expect(mine.body).toMatchObject({ id: 'order-1' })
        const cancelled = await request(storeApp()).post('/api/v1/orders/order-1/cancel').set('Authorization', bearer(7))
        expect(cancelled.body).toMatchObject({ status: 'CANCELLED' })

        for (const call of [
            request(storeApp()).get('/api/v1/orders/order-1'),
            request(storeApp()).post('/api/v1/orders/order-1/cancel'),
        ]) {
            expect((await call.set('Authorization', bearer(8))).status).toBe(404)
        }
    })

    test('an Order Service that is down gives 503', async () => {
        const down = app('http://127.0.0.1:1')
        expect((await request(down).get('/api/v1/orders/order-1').set('Authorization', bearer(7))).status).toBe(503)
        expect((await request(down).post('/api/v1/orders').set('Authorization', bearer(7)).send({})).status).toBe(503)
    })
})
