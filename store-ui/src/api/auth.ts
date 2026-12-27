import axiosClient, { apiUrl, useMocks } from './config'
import { mergeGuestCart } from './cart'
import { setSession } from './session'
import { Registration, User } from '../types/user'

const mockUser: User = { id: 'demo', name: 'Demo Customer', email: 'demo@example.com', mobile: '+905550000000' }

export const login = async (email: string, password: string): Promise<User> => {
    let token = 'mock-token'
    let user: User = { ...mockUser, email }
    if (!useMocks) {
        const response = await axiosClient.post(apiUrl + 'api/v1/auth/login', { email, password })
        token = response.data.access_token
        const profile = await axiosClient.get(apiUrl + 'api/v1/users/me', { headers: { Authorization: `Bearer ${token}` } })
        user = profile.data
    }
    setSession({ token, user })
    try {
        await mergeGuestCart()
    } catch (err) {
        // The guest cart stays in this browser; signing in still works.
        console.error('Could not move the guest cart', err)
    }
    return user
}

export const register = async (registration: Registration): Promise<User> => {
    if (!useMocks) {
        await axiosClient.post(apiUrl + 'api/v1/auth/register', registration)
    }
    return login(registration.email, registration.password)
}

export const logout = () => setSession(undefined)
