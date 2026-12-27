import request from 'supertest'
import { createApp } from '../src/app'
import { accessToken, FakeService, startFakeService, startSilentService, testConfig, unusedUrl } from './helpers'

let users: FakeService
let products: FakeService
let cart: FakeService
let orders: FakeService

beforeAll(async () => {
    ;[users, products, cart, orders] = await Promise.all([
        startFakeService('users'),
        startFakeService('products'),
        startFakeService('cart'),
        startFakeService('orders'),
    ])
})

afterAll(async () => {
    await Promise.all([users.close(), products.close(), cart.close(), orders.close()])
})

const app = (overrides = {}) =>
    createApp(testConfig({ services: { users: users.url, products: products.url, cart: cart.url, orders: orders.url }, ...overrides }))

describe('routing', () => {
    test('product catalog paths go to the product service unchanged', async () => {
        const res = await request(app()).get('/api/v1/deals')
        expect(res.status).toBe(200)
        expect(res.body).toMatchObject({ service: 'products', path: '/api/v1/deals' })

        const sku = await request(app()).get('/api/v1/products/sku/SHOE-RUN-42?x=1')
        expect(sku.body).toMatchObject({ service: 'products', path: '/api/v1/products/sku/SHOE-RUN-42?x=1' })
    })

    test('cart paths are rewritten for the cart service', async () => {
        const res = await request(app()).get('/api/v1/cart/john@example.com')
        expect(res.body).toMatchObject({ service: 'cart', path: '/cart/john@example.com' })
    })

    test('auth and profile paths go to the user service with the body', async () => {
        const login = await request(app()).post('/api/v1/auth/login').send({ email: 'a@b.c', password: 'secret' })
        expect(login.body).toMatchObject({ service: 'users', path: '/auth/login', body: { email: 'a@b.c' } })

        const me = await request(app()).get('/api/v1/users/me')
        expect(me.body).toMatchObject({ service: 'users', path: '/users/me' })
    })

    test('unknown routes answer 404 in the shared error format', async () => {
        const res = await request(app()).get('/api/v1/unknown')
        expect(res.status).toBe(404)
        expect(res.body.error.code).toBe('NOT_FOUND')
        expect(res.body.requestId).toBe(res.headers['x-request-id'])
    })
})

describe('request id', () => {
    test('a request id is created and forwarded', async () => {
        const res = await request(app()).get('/api/v1/deals')
        expect(res.headers['x-request-id']).toBeTruthy()
        expect(res.body.requestId).toBe(res.headers['x-request-id'])
    })

    test("the caller's request id is kept", async () => {
        const res = await request(app()).get('/api/v1/deals').set('X-Request-Id', 'abc-123')
        expect(res.headers['x-request-id']).toBe('abc-123')
        expect(res.body.requestId).toBe('abc-123')
    })
})

describe('authentication', () => {
    test('writing to the catalog needs a token', async () => {
        const res = await request(app()).post('/api/v1/products').send({ title: 'x' })
        expect(res.status).toBe(401)
        expect(res.body.error.code).toBe('UNAUTHENTICATED')
    })

    test('an administrator can change the catalog and the user id is forwarded', async () => {
        const res = await request(app())
            .post('/api/v1/products')
            .set('Authorization', `Bearer ${accessToken(42, undefined, undefined, 'admin')}`)
            .send({ title: 'x' })
        expect(res.status).toBe(200)
        expect(res.body).toMatchObject({ service: 'products', userId: '42', body: { title: 'x' } })
    })

    test('a customer cannot change the catalog or the search index', async () => {
        const token = `Bearer ${accessToken(42)}`
        for (const call of [
            request(app()).patch('/api/v1/products/1').send({ price: 1 }),
            request(app()).post('/api/v1/products/1/stock').send({ delta: 5 }),
            request(app()).post('/api/v1/index/reindex'),
        ]) {
            const res = await call.set('Authorization', token)
            expect(res.status).toBe(403)
            expect(res.body.error.code).toBe('FORBIDDEN')
        }
    })

    test('tokens with a wrong signature or type are rejected', async () => {
        const wrongSecret = await request(app())
            .delete('/api/v1/products/1')
            .set('Authorization', `Bearer ${accessToken(42, 'other-secret')}`)
        expect(wrongSecret.status).toBe(401)

        const refresh = await request(app())
            .delete('/api/v1/products/1')
            .set('Authorization', `Bearer ${accessToken(42, undefined, 'refresh')}`)
        expect(refresh.status).toBe(401)
    })

    test('reading the catalog is public', async () => {
        const res = await request(app()).get('/api/v1/products')
        expect(res.status).toBe(200)
    })

    test('a user id sent by the client is not trusted', async () => {
        const res = await request(app()).get('/api/v1/deals').set('X-User-Id', '1')
        expect(res.body.userId).toBeNull()
    })

    test('a service does not see the address of the page, so its own CORS list cannot refuse the request', async () => {
        const res = await request(app())
            .post('/api/v1/orders')
            .set('Origin', 'https://localhost:3443')
            .set('Authorization', `Bearer ${accessToken(7)}`)
            .send({ items: [] })
        expect(res.status).toBe(200)
        expect(res.body).toMatchObject({ service: 'orders', origin: null, body: { customerId: 'user-7' } })
    })

    test('the cart can be protected with CART_REQUIRES_AUTH', async () => {
        const res = await request(app({ cartRequiresAuth: true })).get('/api/v1/cart/1')
        expect(res.status).toBe(401)

        const ok = await request(app({ cartRequiresAuth: true }))
            .get('/api/v1/cart/7')
            .set('Authorization', `Bearer ${accessToken(7)}`)
        expect(ok.body).toMatchObject({ service: 'cart', userId: '7' })
    })
})

describe('errors and cross-cutting concerns', () => {
    test('a service that is down answers 503', async () => {
        const res = await request(app({ services: { users: users.url, products: products.url, cart: await unusedUrl(), orders: orders.url } }))
            .get('/api/v1/cart/1')
        expect(res.status).toBe(503)
        expect(res.body.error.code).toBe('SERVICE_UNAVAILABLE')
        expect(res.body.requestId).toBe(res.headers['x-request-id'])
    })

    test('a service that does not answer in time gives 502', async () => {
        const silent = await startSilentService()
        try {
            const res = await request(app({ proxyTimeoutMs: 300, services: { users: users.url, products: products.url, cart: silent.url, orders: orders.url } }))
                .get('/api/v1/cart/1')
            expect(res.status).toBe(502)
            expect(res.body.error.code).toBe('BAD_GATEWAY')
        } finally {
            await silent.close()
        }
    })

    test('CORS is answered by the gateway only', async () => {
        const res = await request(app()).get('/api/v1/deals').set('Origin', 'http://localhost:3000')
        expect(res.headers['access-control-allow-origin']).toBe('http://localhost:3000')

        const other = await request(app()).get('/api/v1/deals').set('Origin', 'http://evil.example')
        expect(other.headers['access-control-allow-origin']).toBeUndefined()
    })

    test('clients are rate limited', async () => {
        const limited = app({ rateLimitPerMinute: 2 })
        await request(limited).get('/api/v1/deals')
        await request(limited).get('/api/v1/deals')
        const res = await request(limited).get('/api/v1/deals')
        expect(res.status).toBe(429)
        expect(res.body.error.code).toBe('TOO_MANY_REQUESTS')
    })

    test('behind the proxy each client address has its own limit', async () => {
        const from = (target: ReturnType<typeof app>, address: string) =>
            request(target).get('/api/v1/deals').set('X-Forwarded-For', address)

        const behindProxy = app({ rateLimitPerMinute: 1, trustProxy: true })
        expect((await from(behindProxy, '10.0.0.1')).status).toBe(200)
        expect((await from(behindProxy, '10.0.0.2')).status).toBe(200)
        expect((await from(behindProxy, '10.0.0.1')).status).toBe(429)

        // Without a proxy the header is only a claim of the client.
        const direct = app({ rateLimitPerMinute: 1 })
        await from(direct, '10.0.0.1')
        expect((await from(direct, '10.0.0.2')).status).toBe(429)
    })
})
