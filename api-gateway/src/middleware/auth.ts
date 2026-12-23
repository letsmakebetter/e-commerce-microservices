import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { GatewayConfig } from '../config'
import { sendError } from '../errors'

interface ProtectedRoute {
    methods: string[] | '*'
    pattern: RegExp
}

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

export const protectedRoutes = (config: GatewayConfig): ProtectedRoute[] => [
    // Catalog maintenance and re-indexing are not for anonymous users.
    { methods: WRITE_METHODS, pattern: /^\/api\/v1\/products(\/|$)/i },
    { methods: '*', pattern: /^\/api\/v1\/index(\/|$)/i },
    { methods: '*', pattern: /^\/api\/v1\/orders(\/|$)/i },
    ...(config.cartRequiresAuth ? [{ methods: '*' as const, pattern: /^\/api\/v1\/cart(\/|$)/i }] : []),
]

/** Returns the user id of a valid access token issued by the User Profile service. */
export const verifyAccessToken = (token: string, secret: string): string | undefined => {
    try {
        const payload = jwt.verify(token, secret, { algorithms: ['HS256'] })
        if (typeof payload === 'object' && payload.type === 'access' && payload.sub) {
            return String(payload.sub)
        }
    } catch {
        // invalid, expired or wrongly signed token
    }
    return undefined
}

/**
 * Verifies the bearer token once at the edge. Services behind the gateway receive
 * the user id in the X-User-Id header; a value sent by the client is never trusted.
 */
export const authenticate = (config: GatewayConfig) => {
    const routes = protectedRoutes(config)
    return (req: Request, res: Response, next: NextFunction) => {
        delete req.headers['x-user-id']

        const header = req.header('authorization')
        const token = header?.startsWith('Bearer ') ? header.slice('Bearer '.length) : undefined
        const userId = token ? verifyAccessToken(token, config.jwtSecret) : undefined

        const isProtected = routes.some(
            (route) => route.pattern.test(req.path) && (route.methods === '*' || route.methods.includes(req.method)),
        )
        if (isProtected && !userId) {
            return sendError(req, res, 401, 'UNAUTHENTICATED', 'A valid access token is required.')
        }
        if (userId) {
            req.headers['x-user-id'] = userId
        }
        next()
    }
}
