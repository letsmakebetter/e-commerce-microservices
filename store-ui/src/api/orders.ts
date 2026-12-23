import axiosClient, { apiUrl, useMocks } from './config'
import { randomId } from './session'
import { Cart } from '../types/cart'
import { Order } from '../types/order'

const ordersUrl = apiUrl + 'api/v1/orders'

// Reserving the stock and paying take longer than a normal request.
const PLACE_TIMEOUT_MS = 15000

// In-memory orders used in mock mode, newest first.
let mockOrders: Order[] = []

const toOrder = (raw: any): Order => ({
    ...raw,
    total: Number(raw.total),
    items: (raw.items ?? []).map((item: any) => ({
        ...item,
        unitPrice: Number(item.unitPrice),
        lineTotal: Number(item.lineTotal),
    })),
})

const mockOrder = (cart: Cart, paymentMethod: string): Order => {
    const paid = paymentMethod !== 'pm_card_chargeDeclined'
    return {
        id: randomId(),
        status: paid ? 'PAID' : 'PAYMENT_FAILED',
        total: cart.total,
        currency: cart.currency,
        failureReason: paid ? undefined : 'Your card was declined.',
        items: cart.items.map((item) => ({
            sku: item.sku,
            title: item.title,
            unitPrice: item.price,
            quantity: item.quantity,
            lineTotal: item.price * item.quantity,
        })),
        createdAt: new Date().toISOString(),
    }
}

/**
 * Places an order for everything in the cart. Send the same idempotencyKey again after a
 * timeout: the first order is returned, nothing is paid twice. Prices are not sent; the
 * Order Service reads them from the Product Service.
 */
export const placeOrder = async (cart: Cart, paymentMethod: string, idempotencyKey: string): Promise<Order> => {
    let order: Order
    if (useMocks) {
        order = mockOrder(cart, paymentMethod)
        mockOrders = [order, ...mockOrders]
    } else {
        const response = await axiosClient.post(
            ordersUrl,
            { items: cart.items.map(({ sku, quantity }) => ({ sku, quantity })), paymentMethod },
            { timeout: PLACE_TIMEOUT_MS, headers: { 'Idempotency-Key': idempotencyKey } },
        )
        order = toOrder(response.data)
    }
    if (order.status !== 'PAID') {
        throw new Error(order.failureReason || 'The order was not paid.')
    }
    return order
}

export const getOrders = async (): Promise<Order[]> => {
    if (useMocks) {
        return mockOrders
    }
    const response = await axiosClient.get(ordersUrl)
    return (response.data ?? []).map(toOrder)
}

export const cancelOrder = async (id: string): Promise<Order> => {
    if (useMocks) {
        mockOrders = mockOrders.map((order) => (order.id === id ? { ...order, status: 'CANCELLED' } : order))
        return mockOrders.find((order) => order.id === id) as Order
    }
    const response = await axiosClient.post(`${ordersUrl}/${encodeURIComponent(id)}/cancel`, {}, { timeout: PLACE_TIMEOUT_MS })
    return toOrder(response.data)
}
