const { Router } = require('express')

const VERSION = '1.0.0'

/** /health and /ready in the shared format: 503 while MongoDB does not answer. */
const healthRouter = (db) => {
    const startedAt = Date.now()
    const router = Router()
    router.get(['/health', '/ready'], async (_req, res) => {
        const up = await db.command({ ping: 1 }).then(
            () => true,
            () => false,
        )
        res.status(up ? 200 : 503).json({
            status: up ? 'ok' : 'degraded',
            service: 'user-service',
            version: VERSION,
            uptimeSeconds: Math.round((Date.now() - startedAt) / 1000),
            dependencies: { mongodb: up ? 'up' : 'down' },
            timestamp: new Date().toISOString(),
        })
    })
    return router
}

module.exports = { healthRouter }
