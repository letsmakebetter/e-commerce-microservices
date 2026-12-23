import express, { NextFunction, Request, RequestHandler, Response, Router } from 'express'
import { GatewayConfig } from '../config'
import { ServiceLocator } from '../discovery/locator'
import { sendError } from '../errors'

/** The id carts and orders of a signed-in user are stored under. */
export const customerIdOf = (userId: string) => `user-${userId}`

const userIdOf = (req: Request) => req.headers['x-user-id'] as string | undefined

const forbidden = (req: Request, res: Response) =>
    userIdOf(req)
        ? sendError(req, res, 403, 'FORBIDDEN', 'This belongs to another customer.')
        : sendError(req, res, 401, 'UNAUTHENTICATED', 'A valid access token is required.')

/** Case and spacing must not matter, so " USER-7" cannot get around the check. */
const isAccountCart = (id: string) => /^\s*user-/i.test(id)

const mayUseCart = (req: Request, id: unknown) => {
    const userId = userIdOf(req)
    return typeof id !== 'string' || !isAccountCart(id) || (userId !== undefined && id === customerIdOf(userId))
}

/** Path segments after decoding, or undefined for a path a service could read differently ("//", "..", ";"). */
const plainSegments = (path: string): string[] | undefined => {
    try {
        const segments = path.replace(/^\//, '').replace(/\/$/, '').split('/').map(decodeURIComponent)
        const plain = segments.every((segment) => !['', '.', '..'].includes(segment) && !/[;/\\]/.test(segment))
        return plain ? segments : undefined
    } catch {
        return undefined
    }
}

/** Reads every body as JSON, whatever Content-Type the client claims, and forwards it as JSON. */
const jsonBody = (): RequestHandler[] => [
    express.json({ limit: '100kb', type: () => true }),
    (req, _res, next) => {
        req.headers['content-type'] = 'application/json'
        next()
    },
]

/**
 * The Cart and Order Services trust the customer id they receive, so the gateway
 * checks it here:
 *  - a cart named "user-<id>" is only for that user; guest carts have a random id
 *  - orders are always placed, listed, read and cancelled as the signed-in user
 */
export const ownership = (config: GatewayConfig, locate: ServiceLocator): RequestHandler => {
    const router = Router()
    const json = jsonBody()

    router.use(['/api/v1/cart', '/api/v1/orders'], (req, res, next) =>
        plainSegments(req.originalUrl.split('?')[0])
            ? next()
            : sendError(req, res, 400, 'VALIDATION_ERROR', 'The path is not valid.'),
    )

    router.get('/api/v1/cart', (req, res) => {
        sendError(req, res, 403, 'FORBIDDEN', 'Listing every cart is not available through the gateway.')
    })
    router.post('/api/v1/cart', ...json, (req, res, next) =>
        mayUseCart(req, req.body?.customerId) ? next() : forbidden(req, res),
    )
    router.use('/api/v1/cart/:id', (req, res, next) => (mayUseCart(req, req.params.id) ? next() : forbidden(req, res)))

    router.post('/api/v1/orders', ...json, (req, _res, next) => {
        req.body = { ...req.body, customerId: customerIdOf(userIdOf(req) as string) }
        next()
    })
    router.get('/api/v1/orders', (req, _res, next) => {
        req.url = `/api/v1/orders?customerId=${encodeURIComponent(customerIdOf(userIdOf(req) as string))}`
        next()
    })
    router.use('/api/v1/orders/:id', async (req, res, next) => {
        const id = encodeURIComponent(req.params.id)
        try {
            const response = await fetch(`${await locate('orders')}/orders/${id}`, {
                headers: { 'X-Request-Id': res.locals.requestId },
                signal: AbortSignal.timeout(config.proxyTimeoutMs),
            })
            if (response.ok) {
                const order = (await response.json()) as { customerId?: string }
                if (order.customerId !== customerIdOf(userIdOf(req) as string)) {
                    // Same answer as for an order that does not exist.
                    return sendError(req, res, 404, 'NOT_FOUND', `Order '${req.params.id}' was not found`)
                }
                return next()
            }
            if (response.status === 404) {
                return sendError(req, res, 404, 'NOT_FOUND', `Order '${req.params.id}' was not found`)
            }
            return sendError(req, res, 502, 'BAD_GATEWAY', 'The orders service did not answer correctly.')
        } catch {
            return sendError(req, res, 503, 'SERVICE_UNAVAILABLE', 'The orders service is not reachable.')
        }
    })

    // A body that is not valid JSON, or too large.
    router.use((err: { status?: number }, req: Request, res: Response, _next: NextFunction) => {
        const status = err.status === 413 ? 413 : 400
        sendError(req, res, status, status === 413 ? 'PAYLOAD_TOO_LARGE' : 'VALIDATION_ERROR', 'The request body could not be read.')
    })
    return router
}
