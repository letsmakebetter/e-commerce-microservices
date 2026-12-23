import request from 'supertest'
import { createApp } from '../src/app'
import { FakeService, startFakeService, testConfig, unusedUrl } from './helpers'

let users: FakeService
let products: FakeService

beforeAll(async () => {
    ;[users, products] = await Promise.all([startFakeService('users'), startFakeService('products')])
})

afterAll(async () => {
    await Promise.all([users.close(), products.close()])
})

test('the gateway reports its own health', async () => {
    const res = await request(createApp(testConfig())).get('/health')
    expect(res.status).toBe(200)
    expect(res.body).toMatchObject({ status: 'ok', service: 'api-gateway' })
})

test('service health is degraded when one service is down', async () => {
    const config = testConfig({ services: { users: users.url, products: products.url, cart: await unusedUrl(), orders: users.url } })
    const res = await request(createApp(config)).get('/health/services')
    expect(res.status).toBe(503)
    expect(res.body).toMatchObject({
        status: 'degraded',
        dependencies: { users: 'up', products: 'up', cart: 'down', orders: 'up' },
    })
})

test('service health is ok when every service is up', async () => {
    const config = testConfig({ services: { users: users.url, products: products.url, cart: users.url, orders: users.url } })
    const res = await request(createApp(config)).get('/health/services')
    expect(res.status).toBe(200)
    expect(res.body.status).toBe('ok')
})
