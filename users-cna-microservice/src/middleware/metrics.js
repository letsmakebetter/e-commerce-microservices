const { Router } = require('express')
const { collectDefaultMetrics, Counter, Histogram, Registry } = require('prom-client')

const ROUTES = [
    '/health',
    '/ready',
    '/auth/register',
    '/auth/login',
    '/users/me',
    '/users/me/notifications',
    '/users/me/notifications/read',
]

/** Counts requests with the same metric names as the other services and serves GET /metrics. */
const metrics = () => {
    const registry = new Registry()
    collectDefaultMetrics({ register: registry })
    const requests = new Counter({
        name: 'http_requests_total',
        help: 'HTTP requests answered, by route and status code',
        labelNames: ['method', 'route', 'status'],
        registers: [registry],
    })
    const duration = new Histogram({
        name: 'http_request_duration_seconds',
        help: 'Time to answer an HTTP request',
        labelNames: ['method', 'route'],
        buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
        registers: [registry],
    })

    const router = Router()
    router.get('/metrics', async (_req, res) => {
        res.set('Content-Type', registry.contentType)
        res.end(await registry.metrics())
    })
    router.use((req, res, next) => {
        // Never an unknown path: each one would become its own time series.
        const labels = { method: req.method, route: ROUTES.includes(req.path) ? req.path : 'unmatched' }
        const stop = duration.startTimer(labels)
        res.on('finish', () => {
            stop()
            requests.inc({ ...labels, status: String(res.statusCode) })
        })
        next()
    })
    return router
}

module.exports = { metrics }
