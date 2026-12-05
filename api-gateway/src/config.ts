export interface GatewayConfig {
    port: number
    corsOrigins: string[]
}

const list = (value: string | undefined, fallback: string) =>
    (value ?? fallback).split(',').map((item) => item.trim()).filter(Boolean)

export const loadConfig = (env: NodeJS.ProcessEnv = process.env): GatewayConfig => ({
    port: Number(env.PORT ?? 4000),
    corsOrigins: list(env.CORS_ORIGINS, 'http://localhost:3000'),
})
