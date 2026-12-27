import { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { GatewayConfig } from '../config'
import { sendError } from '../errors'

interface ProtectedRoute {
    methods: string[] | '*'
    pattern: RegExp
    /** Only for users with this role. */
    role?: 'admin'
}

export interface TokenUser {
    id: string
    role?: string
}

const WRITE_METHODS = ['POST', 'PUT', 'PATCH', 'DELETE']

export const protectedRoutes = (config: GatewayConfig): ProtectedRoute[] => [
    // Catalog maintenance and re-indexing are only for administrators.
    { methods: WRITE_METHODS, pattern: /^\/api\/v1\/products(\/|$)/i, role: 'admin' },
    { methods: '*', pattern: /^\/api\/v1\/index(\/|$)/i, role: 'admin' },
    { methods: '*', pattern: /^\/api\/v1\/orders(\/|$)/i },
    ...(config.cartRequiresAuth ? [{ methods: '*' as const, pattern: /^\/api\/v1\/cart(\/|$)/i }] : []),
]

/** Returns the user of a valid access token issued by the User Service. */
export const verifyAccessToken = (token: string, secret: string): TokenUser | undefined => {
    try {
        const payload = jwt.verify(token, secret, { algorithms: ['HS256'] })
        if (typeof payload === 'object' && payload.type === 'access' && payload.sub) {
            return { id: String(payload.sub), role: payload.role }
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
        const user = token ? verifyAccessToken(token, config.jwtSecret) : undefined

        const matching = routes.filter(
            (route) => route.pattern.test(req.path) && (route.methods === '*' || route.methods.includes(req.method)),
        )
        if (matching.length > 0 && !user) {
            return sendError(req, res, 401, 'UNAUTHENTICATED', 'A valid access token is required.')
        }
        if (matching.some((route) => route.role && route.role !== user?.role)) {
            return sendError(req, res, 403, 'FORBIDDEN', 'Only an administrator can do this.')
        }
        if (user) {
            req.headers['x-user-id'] = user.id
        }
        next()
    }
}
