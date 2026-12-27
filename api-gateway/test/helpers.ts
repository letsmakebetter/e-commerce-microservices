import express from 'express'
import type { Server } from 'http'
import type { AddressInfo } from 'net'
import jwt from 'jsonwebtoken'
import { GatewayConfig } from '../src/config'

export const SECRET = 'test-secret'

export interface FakeService {
    url: string
    close: () => Promise<void>
}

/** A downstream service that echoes what it received. */
export const startFakeService = (name: string): Promise<FakeService> =>
    new Promise((resolve) => {
        const app = express()
        app.use(express.json())
        app.get('/health', (_req, res) => {
            res.json({ status: 'ok', service: name })
        })
        app.all('*', (req, res) => {
            res.setHeader('Access-Control-Allow-Origin', '*')
            res.json({
                service: name,
                method: req.method,
                path: req.originalUrl,
                body: req.body,
                requestId: req.header('x-request-id'),
                userId: req.header('x-user-id') ?? null,
                origin: req.header('origin') ?? null,
            })
        })
        const server: Server = app.listen(0, () => {
            const { port } = server.address() as AddressInfo
            resolve({
                url: `http://127.0.0.1:${port}`,
                close: () => new Promise((done) => server.close(() => done())),
            })
        })
    })

/** A URL where nothing is listening (port 1 is never used by a local service). */
export const unusedUrl = async () => 'http://127.0.0.1:1'

/** A downstream service that accepts connections but never answers. */
export const startSilentService = (): Promise<FakeService> =>
    new Promise((resolve) => {
        const app = express()
        app.all('*', () => {
            // never answers
        })
        const server: Server = app.listen(0, () => {
            const { port } = server.address() as AddressInfo
            resolve({
                url: `http://127.0.0.1:${port}`,
                close: () =>
                    new Promise((done) => {
                        server.closeAllConnections()
                        server.close(() => done())
                    }),
            })
        })
    })

export const testConfig = (overrides: Partial<GatewayConfig> = {}): GatewayConfig => ({
    port: 0,
    corsOrigins: ['http://localhost:3000'],
    services: { users: 'http://127.0.0.1:1', products: 'http://127.0.0.1:1', cart: 'http://127.0.0.1:1', orders: 'http://127.0.0.1:1' },
    proxyTimeoutMs: 2000,
    jwtSecret: SECRET,
    cartRequiresAuth: false,
    rateLimitPerMinute: 1000,
    consulUrl: '',
    serviceAddress: 'localhost',
    servicePort: 4000,
    trustProxy: false,
    ...overrides,
})

export const accessToken = (userId: number, secret = SECRET, type = 'access', role = 'customer') =>
    jwt.sign({ sub: String(userId), type, role }, secret, { algorithm: 'HS256', expiresIn: '5m' })
