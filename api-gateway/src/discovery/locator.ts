import { GatewayConfig, ServiceName } from '../config'
import { log } from '../log'

const CACHE_MS = 15000

/** The names the services register under in Consul. */
const CONSUL_NAMES: Record<ServiceName, string> = {
    users: 'user-profile',
    products: 'product-service',
    cart: 'cart-service',
    orders: 'order-service',
}

interface ConsulEntry {
    Node?: { Address?: string }
    Service?: { Address?: string; Port?: number }
}

export type ServiceLocator = (name: ServiceName) => Promise<string>

/**
 * Finds a healthy instance of a service through Consul. Without Consul, or when it
 * knows no healthy instance, the configured address is used.
 */
export const createLocator = (config: GatewayConfig): ServiceLocator => {
    const cache = new Map<ServiceName, { urls: string[]; expires: number }>()

    const lookup = async (name: ServiceName): Promise<string[]> => {
        try {
            const response = await fetch(`${config.consulUrl}/v1/health/service/${CONSUL_NAMES[name]}?passing=true`, {
                signal: AbortSignal.timeout(1000),
            })
            if (!response.ok) {
                throw new Error(`Consul answered ${response.status}`)
            }
            const entries = (await response.json()) as ConsulEntry[]
            return entries.flatMap(({ Node, Service }) => {
                const host = Service?.Address || Node?.Address
                return host && Service?.Port ? [`http://${host}:${Service.Port}`] : []
            })
        } catch (err) {
            log('warn', 'Consul lookup failed, using the configured address', { target: name, error: String(err) })
            return []
        }
    }

    return async (name) => {
        if (!config.consulUrl) {
            return config.services[name]
        }
        let entry = cache.get(name)
        if (!entry || entry.expires < Date.now()) {
            entry = { urls: await lookup(name), expires: Date.now() + CACHE_MS }
            cache.set(name, entry)
        }
        const { urls } = entry
        return urls.length > 0 ? urls[Math.floor(Math.random() * urls.length)] : config.services[name]
    }
}
