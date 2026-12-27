import { Router } from 'express'
import type { IncomingMessage, ServerResponse } from 'http'
import type { Socket } from 'net'
import { createProxyMiddleware, fixRequestBody } from 'http-proxy-middleware'
import { GatewayConfig } from '../config'
import { ServiceLocator } from '../discovery/locator'
import { errorBody } from '../errors'
import { matches, serviceRoutes } from './table'

const UNREACHABLE = ['ECONNREFUSED', 'ENOTFOUND', 'EAI_AGAIN', 'EHOSTUNREACH']

export const proxyRoutes = (config: GatewayConfig, locate: ServiceLocator) => {
    const router = Router()
    for (const route of serviceRoutes) {
        router.use(
            createProxyMiddleware<IncomingMessage, ServerResponse>({
                target: config.services[route.service],
                router: () => locate(route.service),
                changeOrigin: true,
                pathFilter: matches(route.prefixes),
                pathRewrite: route.pathRewrite,
                proxyTimeout: config.proxyTimeoutMs,
                on: {
                    proxyReq: (proxyReq, req) => {
                        // CORS is decided here. A service that sees an address it does not know
                        // in Origin would refuse the request.
                        proxyReq.removeHeader('origin')
                        // Sends a body the gateway has already parsed (see middleware/ownership.ts).
                        fixRequestBody(proxyReq, req)
                    },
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
