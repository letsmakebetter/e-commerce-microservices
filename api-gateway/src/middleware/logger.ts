import { NextFunction, Request, Response } from 'express'
import { log } from '../log'

/** Called every few seconds by Docker, Consul and Prometheus. */
const QUIET_PATHS = ['/health', '/ready', '/metrics', '/health/services']

/** One JSON line per request, collected from stdout by the logging stack. */
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
    const start = process.hrtime.bigint()
    const { path } = req
    res.on('finish', () => {
        const durationMs = Math.round(Number(process.hrtime.bigint() - start) / 1e6)
        const level = QUIET_PATHS.includes(path) ? 'debug' : res.statusCode >= 500 ? 'error' : 'info'
        log(level, 'request', {
            requestId: res.locals.requestId,
            method: req.method,
            path: req.originalUrl,
            status: res.statusCode,
            durationMs,
            userId: req.headers['x-user-id'],
        })
    })
    next()
}
