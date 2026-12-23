export interface CartItem {
    productId: string
    sku: string
    title: string
    quantity: number
    price: number
    currency: string
}

export interface Cart {
    customerId: string
    items: CartItem[]
    total: number
    currency: string
}
