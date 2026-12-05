import { Router } from 'express'

const startedAt = Date.now()
const VERSION = '1.0.0'

const ownHealth = () => ({
    status: 'ok',
    service: 'api-gateway',
    version: VERSION,
    uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
    timestamp: new Date().toISOString(),
})

export const healthRouter = () => {
    const router = Router()

    router.get(['/health', '/ready'], (_req, res) => {
        res.json(ownHealth())
    })

    return router
}
