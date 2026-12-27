import cors from 'cors'
import express from 'express'
import helmet from 'helmet'
import { GatewayConfig } from './config'
import { createLocator } from './discovery/locator'
import { sendError } from './errors'
import { authenticate } from './middleware/auth'
import { requestLogger } from './middleware/logger'
import { metrics } from './middleware/metrics'
import { ownership } from './middleware/ownership'
import { rateLimiter } from './middleware/rateLimit'
import { requestId } from './middleware/requestId'
import { healthRouter } from './routes/health'
import { proxyRoutes } from './routes/proxy'

export const createApp = (config: GatewayConfig) => {
    const app = express()
    const locate = createLocator(config)
    app.disable('x-powered-by')
    // One proxy at most, so a client cannot choose its own address.
    app.set('trust proxy', config.trustProxy ? 1 : false)

    app.use(requestId)
    app.use(requestLogger)
    app.use(metrics())
    app.use(helmet())
    app.use(cors({ origin: config.corsOrigins, exposedHeaders: ['X-Request-Id'] }))

    app.use(healthRouter(config, locate))
    app.use(rateLimiter(config))
    app.use(authenticate(config))
    app.use(ownership(config, locate))
    app.use(proxyRoutes(config, locate))

    app.use((req, res) => sendError(req, res, 404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`))
    return app
}
