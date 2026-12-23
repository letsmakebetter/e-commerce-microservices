import axiosClient, { apiUrl, useMocks } from './config'
import { customerId, guestId } from './session'
import { Cart, CartItem } from '../types/cart'

/** Fired on window after the cart was saved or cleared. */
export const CART_CHANGED = 'store-cart-changed'

const cartUrl = apiUrl + 'api/v1/cart'

const emptyCart = (id: string): Cart => ({ customerId: id, items: [], total: 0, currency: 'USD' })

// In-memory carts used in mock mode.
const mockCarts = new Map<string, Cart>()

const calculateTotal = (items: CartItem[]) =>
    items.reduce((sum, item) => sum + item.price * item.quantity, 0)

const loadCart = async (id: string): Promise<Cart> => {
    if (useMocks) {
        return mockCarts.get(id) ?? emptyCart(id)
    }
    const response = await axiosClient.get(cartUrl + '/' + encodeURIComponent(id))
    return response.data ? { ...response.data, items: response.data.items ?? [] } : emptyCart(id)
}

const saveCart = async (cart: Cart): Promise<Cart> => {
    let saved = { ...cart, total: calculateTotal(cart.items) }
    if (useMocks) {
        mockCarts.set(cart.customerId, saved)
    } else {
        const response = await axiosClient.post(cartUrl, saved)
        saved = response.data || saved
    }
    window.dispatchEvent(new Event(CART_CHANGED))
    return saved
}

const deleteCart = async (id: string) => {
    if (useMocks) {
        mockCarts.delete(id)
    } else {
        await axiosClient.delete(cartUrl + '/' + encodeURIComponent(id))
    }
    window.dispatchEvent(new Event(CART_CHANGED))
}

const withItems = (items: CartItem[], added: CartItem[]) =>
    added.reduce(
        (merged, item) =>
            merged.some((i) => i.sku === item.sku)
                ? merged.map((i) => (i.sku === item.sku ? { ...i, quantity: i.quantity + item.quantity } : i))
                : [...merged, item],
        items,
    )

/** Fails when the cart cannot be loaded, so a cart is never overwritten by an empty one. */
export const getCart = (): Promise<Cart> => loadCart(customerId())

const addToCart = async (item: CartItem): Promise<Cart> => {
    const cart = await getCart()
    return saveCart({ ...cart, items: withItems(cart.items, [item]) })
}

export default addToCart

export const updateQuantity = async (sku: string, quantity: number): Promise<Cart> => {
    const cart = await getCart()
    const items = quantity > 0
        ? cart.items.map((i) => (i.sku === sku ? { ...i, quantity } : i))
        : cart.items.filter((i) => i.sku !== sku)
    return saveCart({ ...cart, items })
}

export const clearCart = () => deleteCart(customerId())

/** After signing in: what was put in the cart before goes into the cart of the account. */
export const mergeGuestCart = async () => {
    const guest = await loadCart(guestId())
    if (guest.items.length === 0 || guest.customerId === customerId()) {
        return
    }
    const cart = await getCart()
    await saveCart({ ...cart, items: withItems(cart.items, guest.items) })
    await deleteCart(guest.customerId)
}
