export interface ServiceTargets {
    users: string
    products: string
    cart: string
    orders: string
}

export type ServiceName = keyof ServiceTargets

export interface GatewayConfig {
    port: number
    corsOrigins: string[]
    services: ServiceTargets
    proxyTimeoutMs: number
    jwtSecret: string
    cartRequiresAuth: boolean
    rateLimitPerMinute: number
    /** Empty: no service discovery, the addresses in `services` are used. */
    consulUrl: string
    serviceAddress: string
    servicePort: number
    /** True behind the store's nginx: the client address is read from X-Forwarded-For. */
    trustProxy: boolean
}

const list = (value: string | undefined, fallback: string) =>
    (value ?? fallback).split(',').map((item) => item.trim()).filter(Boolean)

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): GatewayConfig => {
    const port = Number(env.PORT ?? 4000)
    return {
        port,
        corsOrigins: list(env.CORS_ORIGINS, 'http://localhost:3000'),
        services: {
            users: env.USERS_SERVICE_URL ?? 'http://localhost:9090',
            products: env.PRODUCTS_SERVICE_URL ?? 'http://localhost:8000',
            cart: env.CART_SERVICE_URL ?? 'http://localhost:8080',
            orders: env.ORDERS_SERVICE_URL ?? 'http://localhost:8082',
        },
        proxyTimeoutMs: Number(env.PROXY_TIMEOUT_MS ?? 10000),
        // Must be the same secret the User Service signs its tokens with.
        jwtSecret: env.JWT_SECRET_KEY ?? 'development-only-change-me',
        cartRequiresAuth: env.CART_REQUIRES_AUTH === 'true',
        rateLimitPerMinute: Number(env.RATE_LIMIT_PER_MINUTE ?? 120),
        consulUrl: (env.CONSUL_URL ?? '').replace(/\/$/, ''),
        serviceAddress: env.SERVICE_ADDRESS ?? 'localhost',
        servicePort: Number(env.SERVICE_PORT ?? port),
        trustProxy: env.TRUST_PROXY === 'true',
    }
}
