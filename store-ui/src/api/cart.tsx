import axiosClient, { apiUrl, useMocks } from './config'
import { Cart, CartItem } from '../types/cart'

// Until the User Profile service provides login, a fixed demo customer is used.
export const CUSTOMER_ID = 'john@example.com'

const emptyCart = (): Cart => ({ customerId: CUSTOMER_ID, items: [], total: 0, currency: 'USD' })

// In-memory cart used in mock mode.
let mockCart: Cart = emptyCart()

const calculateTotal = (items: CartItem[]) =>
    items.reduce((sum, item) => sum + item.price * item.quantity, 0)

const saveCart = async (cart: Cart): Promise<Cart> => {
    const updated = { ...cart, total: calculateTotal(cart.items) }
    if (useMocks) {
        mockCart = updated
        return mockCart
    }
    const response = await axiosClient.post(apiUrl + 'api/v1/cart', updated)
    return response.data || updated
}

export const getCart = async (): Promise<Cart> => {
    if (useMocks) {
        return mockCart
    }
    try {
        const response = await axiosClient.get(apiUrl + 'api/v1/cart/' + encodeURIComponent(CUSTOMER_ID))
        return response.data || emptyCart()
    } catch (err) {
        console.error('Could not load cart', err)
        return emptyCart()
    }
}

const addToCart = async (item: CartItem): Promise<Cart> => {
    const cart = await getCart()
    const items = cart.items ?? []
    const existing = items.find((i) => i.sku === item.sku)
    const merged = existing
        ? items.map((i) => (i.sku === item.sku ? { ...i, quantity: i.quantity + item.quantity } : i))
        : [...items, item]
    return saveCart({ ...cart, items: merged })
}

export default addToCart

export const updateQuantity = async (sku: string, quantity: number): Promise<Cart> => {
    const cart = await getCart()
    const items = quantity > 0
        ? cart.items.map((i) => (i.sku === sku ? { ...i, quantity } : i))
        : cart.items.filter((i) => i.sku !== sku)
    return saveCart({ ...cart, items })
}
