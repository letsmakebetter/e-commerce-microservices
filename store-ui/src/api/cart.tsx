import { Cart, CartItem } from '../types/cart'

// Until the User Profile service provides login, a fixed demo customer is used.
export const CUSTOMER_ID = 'john@example.com'

// In-memory mock cart; will be connected to the Cart API later.
let mockCart: Cart = { customerId: CUSTOMER_ID, items: [], total: 0, currency: 'USD' }

const calculateTotal = (items: CartItem[]) =>
    items.reduce((sum, item) => sum + item.price * item.quantity, 0)

export const getCart = async (): Promise<Cart> => mockCart

const addToCart = async (item: CartItem): Promise<Cart> => {
    const existing = mockCart.items.find((i) => i.sku === item.sku)
    const items = existing
        ? mockCart.items.map((i) => (i.sku === item.sku ? { ...i, quantity: i.quantity + item.quantity } : i))
        : [...mockCart.items, item]
    mockCart = { ...mockCart, items, total: calculateTotal(items) }
    return mockCart
}

export default addToCart
