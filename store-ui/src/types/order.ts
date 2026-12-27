// Shapes follow order-cna-microservice/README.md; the API layer converts prices to numbers.
export type OrderStatus = 'PENDING_PAYMENT' | 'PAID' | 'PAYMENT_FAILED' | 'CANCELLED'

export interface OrderItem {
    sku: string
    title: string
    unitPrice: number
    quantity: number
    lineTotal: number
}

export interface Invoice {
    number: string
    issuedAt: string
    orderId: string
    status: 'PAID' | 'REFUNDED'
    items: OrderItem[]
    total: number
    currency: string
    paymentId?: string
}

export interface Order {
    id: string
    status: OrderStatus
    total: number
    currency: string
    failureReason?: string
    items: OrderItem[]
    createdAt: string
}
