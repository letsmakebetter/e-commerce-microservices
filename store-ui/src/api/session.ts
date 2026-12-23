import { User } from '../types/user'

export interface Session {
    token: string
    user: User
}

const SESSION_KEY = 'store.session'
const GUEST_KEY = 'store.guestId'

/** Fired on window when somebody signs in or out, or the access token expires. */
export const SESSION_CHANGED = 'store-session-changed'

export const randomId = () => {
    const bytes = new Uint8Array(16)
    if (window.crypto?.getRandomValues) {
        window.crypto.getRandomValues(bytes)
    } else {
        bytes.forEach((_, i) => { bytes[i] = Math.floor(Math.random() * 256) })
    }
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('')
}

export const getSession = (): Session | undefined => {
    try {
        const stored = localStorage.getItem(SESSION_KEY)
        return stored ? JSON.parse(stored) : undefined
    } catch {
        return undefined
    }
}

export const setSession = (session?: Session) => {
    if (session) {
        localStorage.setItem(SESSION_KEY, JSON.stringify(session))
    } else {
        localStorage.removeItem(SESSION_KEY)
    }
    window.dispatchEvent(new Event(SESSION_CHANGED))
}

export const guestId = () => {
    let id = localStorage.getItem(GUEST_KEY)
    if (!id) {
        id = 'guest-' + randomId()
        localStorage.setItem(GUEST_KEY, id)
    }
    return id
}

/** The cart id: the account when signed in, otherwise a random id kept in this browser. */
export const customerId = () => {
    const session = getSession()
    return session ? `user-${session.user.id}` : guestId()
}

