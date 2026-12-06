export interface ServiceTargets {
    users: string
    products: string
    cart: string
}

export interface GatewayConfig {
    port: number
    corsOrigins: string[]
    services: ServiceTargets
    proxyTimeoutMs: number
}

const list = (value: string | undefined, fallback: string) =>
    (value ?? fallback).split(',').map((item) => item.trim()).filter(Boolean)

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): GatewayConfig => ({
    port: Number(env.PORT ?? 4000),
    corsOrigins: list(env.CORS_ORIGINS, 'http://localhost:3000'),
    services: {
        users: env.USERS_SERVICE_URL ?? 'http://localhost:9090',
        products: env.PRODUCTS_SERVICE_URL ?? 'http://localhost:8000',
        cart: env.CART_SERVICE_URL ?? 'http://localhost:8080',
    },
    proxyTimeoutMs: Number(env.PROXY_TIMEOUT_MS ?? 10000),
})
