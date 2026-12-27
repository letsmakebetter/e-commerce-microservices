const list = (value, fallback) => (value ?? fallback).split(',').map((item) => item.trim()).filter(Boolean)

const loadConfig = (env = process.env) => {
    const port = Number(env.PORT ?? 9090)
    return {
        port,
        mongoUrl: env.MONGODB_URL ?? 'mongodb://localhost:27017',
        mongoDatabase: env.MONGODB_DATABASE ?? 'users',
        // Must be the same secret the API Gateway checks the tokens with.
        jwtSecret: env.JWT_SECRET_KEY ?? 'development-only-change-me',
        tokenMinutes: Number(env.ACCESS_TOKEN_EXPIRE_MINUTES ?? 60),
        corsOrigins: list(env.CORS_ORIGINS, 'http://localhost:3000'),
        // Both empty: no administrator is created.
        adminEmail: env.ADMIN_EMAIL ?? '',
        adminPassword: env.ADMIN_PASSWORD ?? '',
        // Empty: order events are not read.
        rabbitUrl: env.RABBITMQ_URL ?? '',
        eventsExchange: env.EVENTS_EXCHANGE ?? 'ecommerce.events',
        // Empty: no service discovery.
        consulUrl: (env.CONSUL_URL ?? '').replace(/\/$/, ''),
        serviceAddress: env.SERVICE_ADDRESS ?? 'localhost',
        servicePort: Number(env.SERVICE_PORT ?? port),
    }
}

module.exports = { loadConfig }
