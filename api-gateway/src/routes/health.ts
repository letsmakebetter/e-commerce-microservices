import { Router } from 'express'
import { GatewayConfig, ServiceTargets } from '../config'

const startedAt = Date.now()
const VERSION = '1.0.0'

const ownHealth = () => ({
    status: 'ok',
    service: 'api-gateway',
    version: VERSION,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
})

const checkService = async (baseUrl: string): Promise<'up' | 'down'> => {
    try {
        const response = await fetch(new URL('/health', baseUrl), { signal: AbortSignal.timeout(2000) })
        return response.ok ? 'up' : 'down'
    } catch {
        return 'down'
    }
}

export const healthRouter = (config: GatewayConfig) => {
    const router = Router()

    router.get(['/health', '/ready'], (_req, res) => {
        res.json(ownHealth())
    })

    // Health of every service behind the gateway, in the shared health format.
    router.get('/health/services', async (_req, res) => {
        const names = Object.keys(config.services) as (keyof ServiceTargets)[]
        const results = await Promise.all(names.map((name) => checkService(config.services[name])))
        const dependencies = Object.fromEntries(names.map((name, i) => [name, results[i]]))
        const allUp = results.every((result) => result === 'up')
        res.status(allUp ? 200 : 503).json({ ...ownHealth(), status: allUp ? 'ok' : 'degraded', dependencies })
    })

    return router
}
