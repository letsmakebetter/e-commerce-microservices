import express from 'express'
import type { AddressInfo } from 'net'
import type { Server } from 'http'
import request from 'supertest'
import { createApp } from '../src/app'
import { registerWithConsul } from '../src/discovery/registration'
import { FakeService, startFakeService, testConfig } from './helpers'

let products: FakeService
let consul: Server
let consulUrl: string
const calls: { path: string; body: any }[] = []

beforeAll(async () => {
    products = await startFakeService('products')
    const app = express()
    app.use(express.json())
    app.get('/v1/health/service/:name', (req, res) => {
        const { hostname, port } = new URL(products.url)
        res.json(req.params.name === 'product-service' ? [{ Service: { Address: hostname, Port: Number(port) } }] : [])
    })
    app.put('/v1/agent/service/*', (req, res) => {
        calls.push({ path: req.path, body: req.body })
        res.end()
    })
    await new Promise<void>((resolve) => {
        consul = app.listen(0, () => resolve())
    })
    consulUrl = `http://127.0.0.1:${(consul.address() as AddressInfo).port}`
})

afterAll(async () => {
    await Promise.all([products.close(), new Promise((done) => consul.close(done))])
})

test('a service is found through Consul', async () => {
    const res = await request(createApp(testConfig({ consulUrl }))).get('/api/v1/deals')
    expect(res.body).toMatchObject({ service: 'products', path: '/api/v1/deals' })
})

test('the configured address is used when Consul has no instance or is down', async () => {
    const services = { ...testConfig().services, cart: products.url }
    const none = await request(createApp(testConfig({ consulUrl, services }))).get('/api/v1/cart/1')
    expect(none.status).toBe(200)
    const down = await request(createApp(testConfig({ consulUrl: 'http://127.0.0.1:1', services }))).get('/api/v1/cart/1')
    expect(down.status).toBe(200)
})

test('the gateway registers with the metrics tag and deregisters', async () => {
    const deregister = registerWithConsul(testConfig({ consulUrl, serviceAddress: 'api-gateway' }))
    while (calls.length === 0) {
        await new Promise((resolve) => setTimeout(resolve, 10))
    }
    await new Promise((resolve) => setTimeout(resolve, 50))
    expect(calls[0]).toMatchObject({
        path: '/v1/agent/service/register',
        body: { Name: 'api-gateway', Address: 'api-gateway', Port: 4000, Check: { HTTP: 'http://api-gateway:4000/ready' } },
    })
    expect(calls[0].body.Tags).toContain('metrics')
    await deregister()
    expect(calls[1].path).toBe(`/v1/agent/service/deregister/${calls[0].body.ID}`)
})

test('metrics count requests by route prefix, not by path', async () => {
    const app = createApp(testConfig({ consulUrl }))
    await request(app).get('/api/v1/products/301671')
    await request(app).get('/nothing/here')
    const res = await request(app).get('/metrics')
    expect(res.text).toContain('http_requests_total{method="GET",route="/api/v1/products",status="200"} 1')
    expect(res.text).toContain('http_requests_total{method="GET",route="unmatched",status="404"} 1')
    expect(res.text).toContain('http_request_duration_seconds_bucket')
    expect(res.text).not.toContain('301671')
})
