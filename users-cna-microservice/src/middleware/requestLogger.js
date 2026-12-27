const { log } = require('../log')

/** Called every few seconds by Docker, Consul and Prometheus. */
const QUIET_PATHS = ['/health', '/ready', '/metrics']

const requestLogger = (req, res, next) => {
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
            userId: res.locals.user?.id,
        })
    })
    next()
}

module.exports = { requestLogger }
