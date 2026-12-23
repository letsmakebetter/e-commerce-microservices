import { ServiceName } from '../config'

export interface ServiceRoute {
    service: ServiceName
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
    {
        service: 'orders',
        prefixes: ['/api/v1/orders'],
        pathRewrite: { '^/api/v1/orders': '/orders' },
    },
]

export const matches = (prefixes: string[]) => (path: string) =>
    prefixes.some((prefix) => path === prefix || path.startsWith(prefix + '/') || path.startsWith(prefix + '?'))
