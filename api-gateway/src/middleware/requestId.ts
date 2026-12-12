import { randomUUID } from 'crypto'
import { NextFunction, Request, Response } from 'express'

export const REQUEST_ID_HEADER = 'x-request-id'

/**
 * Keeps the caller's X-Request-Id (or creates one) so a request can be followed
 * through the gateway and every service it reaches.
 */
export const requestId = (req: Request, res: Response, next: NextFunction) => {
    const incoming = req.header(REQUEST_ID_HEADER)
    const id = incoming && incoming.length <= 128 ? incoming : randomUUID()
    req.headers[REQUEST_ID_HEADER] = id
    res.locals.requestId = id
    res.setHeader('X-Request-Id', id)
    next()
}
