import { Router } from 'express'
import type { IncomingMessage, ServerResponse } from 'http'
import type { Socket } from 'net'
import { createProxyMiddleware } from 'http-proxy-middleware'
import { GatewayConfig, ServiceTargets } from '../config'
import { errorBody } from '../errors'

interface ServiceRoute {
    service: keyof ServiceTargets
    prefixes: string[]
    pathRewrite?: Record<string, string>
}

/** Which path prefix goes to which service. */
export const serviceRoutes: ServiceRoute[] = [
    {
        service: 'users',
        prefixes: ['/api/v1/auth', '/api/v1/users'],
        pathRewrite: { '^/api/v1/auth': '/auth', '^/api/v1/users': '/users' },
    },
    {
        service: 'products',
        prefixes: [
            '/api/v1/products',
            '/api/v1/categories',
            '/api/v1/departments',
            '/api/v1/brands',
            '/api/v1/deals',
            '/api/v1/search',
            '/api/v1/index',
        ],
    },
    {
        service: 'cart',
        prefixes: ['/api/v1/cart'],
        pathRewrite: { '^/api/v1/cart': '/cart' },
    },
]

const matches = (prefixes: string[]) => (path: string) =>
    prefixes.some((prefix) => path === prefix || path.startsWith(prefix + '/') || path.startsWith(prefix + '?'))

const UNREACHABLE = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH']

export const proxyRoutes = (config: GatewayConfig) => {
    const router = Router()
    for (const route of serviceRoutes) {
        router.use(
            createProxyMiddleware<IncomingMessage, ServerResponse>({
                target: config.services[route.service],
                changeOrigin: true,
                pathFilter: matches(route.prefixes),
                pathRewrite: route.pathRewrite,
                proxyTimeout: config.proxyTimeoutMs,
                on: {
                    proxyRes: (proxyRes) => {
                        // The gateway is the only place that answers CORS.
                        for (const header of Object.keys(proxyRes.headers)) {
                            if (header.startsWith('access-control-')) {
                                delete proxyRes.headers[header]
                            }
                        }
                    },
                    error: (err, req, res) => {
                        const requestId = String(req.headers['x-request-id'] ?? '')
                        if (typeof (res as ServerResponse).writeHead !== 'function') {
                            // a raw socket (WebSocket upgrade): nothing to answer
                            (res as Socket).destroy()
                            return
                        }
                        const response = res as ServerResponse
                        const code = (err as NodeJS.ErrnoException).code ?? ''
                        const unreachable = UNREACHABLE.includes(code)
                        const status = unreachable ? 503 : 502
                        const body = unreachable
                            ? errorBody('SERVICE_UNAVAILABLE', `The ${route.service} service is not reachable.`, requestId)
                            : errorBody('BAD_GATEWAY', `The ${route.service} service did not answer correctly.`, requestId)
                        if (!response.headersSent) {
                            response.writeHead(status, { 'Content-Type': 'application/json', 'X-Request-Id': requestId })
                        }
                        response.end(JSON.stringify(body))
                    },
                },
            }),
        )
    }
    return router
}
