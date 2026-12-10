import { NextFunction, Request, Response } from 'express'

/** One JSON line per request: easy to read locally and to ship to a log stack later. */
export const requestLogger = (req: Request, res: Response, next: NextFunction) => {
    if (process.env.NODE_ENV === 'test') {
        return next()
    }
    const start = process.hrtime.bigint()
    res.on('finish', () => {
        const durationMs = Number(process.hrtime.bigint() - start) / 1e6
        console.log(JSON.stringify({
            time: new Date().toISOString(),
            requestId: res.locals.requestId,
            method: req.method,
            path: req.originalUrl,
            status: res.statusCode,
            durationMs: Math.round(durationMs),
            userId: req.headers['x-user-id'],
        }))
    })
    next()
}
