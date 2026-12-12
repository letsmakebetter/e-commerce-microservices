import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { GatewayConfig } from './config'
import { sendError } from './errors'
import { authenticate } from './middleware/auth'
import { requestLogger } from './middleware/logger'
import { rateLimiter } from './middleware/rateLimit'
import { requestId } from './middleware/requestId'
import { healthRouter } from './routes/health'
import { proxyRoutes } from './routes/proxy'

export const createApp = (config: GatewayConfig) => {
    const app = express()
    app.disable('x-powered-by')

    app.use(requestId)
    app.use(requestLogger)
    app.use(helmet())
    app.use(cors({ origin: config.corsOrigins, exposedHeaders: ['X-Request-Id'] }))

    app.use(healthRouter(config))
    app.use(rateLimiter(config))
    app.use(authenticate(config))
    app.use(proxyRoutes(config))

    app.use((req, res) => sendError(req, res, 404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`))
    return app
}
