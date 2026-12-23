import { NextFunction, Request, Response, Router } from 'express'
import { collectDefaultMetrics, Counter, Histogram, Registry } from 'prom-client'
import { matches, serviceRoutes } from '../routes/table'

const OWN_ROUTES = ['/health', '/ready', '/health/services']

const PREFIXES = serviceRoutes.flatMap((route) => route.prefixes)

/** The route prefix, never the real path: every product id would become its own time series. */
export const routeLabel = (path: string) => {
    if (OWN_ROUTES.includes(path)) {
        return path
    }
    return PREFIXES.find((prefix) => matches([prefix])(path)) ?? 'unmatched'
}

/** Counts requests with the same metric names as the other services and serves GET /metrics. */
export const metrics = () => {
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
    router.use((req: Request, res: Response, next: NextFunction) => {
        const labels = { method: req.method, route: routeLabel(req.path) }
        const stop = duration.startTimer(labels)
        res.on('finish', () => {
            stop()
            requests.inc({ ...labels, status: String(res.statusCode) })
        })
        next()
    })
    return router
}
