const cors = require('cors')
const express = require('express')
const helmet = require('helmet')
const swaggerUi = require('swagger-ui-express')
const { ApiError, errorHandler } = require('./errors')
const { metrics } = require('./middleware/metrics')
const { requestId } = require('./middleware/requestId')
const { requestLogger } = require('./middleware/requestLogger')
const openapi = require('./openapi.json')
const { createNotificationRepository } = require('./repositories/notifications')
const { createUserRepository } = require('./repositories/users')
const { authRouter } = require('./routes/auth')
const { healthRouter } = require('./routes/health')
const { usersRouter } = require('./routes/users')

const createApp = (config, db) => {
    const users = createUserRepository(db)
    const notifications = createNotificationRepository(db)
    const app = express()
    app.disable('x-powered-by')

    app.use(requestId)
    app.use(requestLogger)
    app.use(metrics())
    app.use(cors({ origin: config.corsOrigins, exposedHeaders: ['X-Request-Id'] }))

    app.get('/openapi.json', (_req, res) => res.json(openapi))
    app.use('/docs', swaggerUi.serve, swaggerUi.setup(openapi))

    app.use(helmet())
    app.use(healthRouter(db))
    app.use(express.json({ limit: '100kb' }))
    app.use('/auth', authRouter(config, users))
    app.use('/users', usersRouter(config, users, notifications))

    app.use((req, _res, next) => next(new ApiError(404, 'NOT_FOUND', `No route for ${req.method} ${req.path}`)))
    app.use(errorHandler)
    return app
}

module.exports = { createApp }
