import axios from "axios"
import { getSession, setSession } from "./session"

const axiosClient = axios.create({
    timeout: 5000,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    }
})

// Every request goes through the API Gateway (see api-gateway/).
export const apiUrl = process.env.REACT_APP_API_GATEWAY_URL || 'http://localhost:4000/'

// Mock data is used unless REACT_APP_USE_MOCKS=false is set.
export const useMocks = process.env.REACT_APP_USE_MOCKS !== 'false'

axiosClient.interceptors.request.use((config) => {
    const session = getSession()
    if (session) {
        config.headers = { Authorization: `Bearer ${session.token}`, ...config.headers }
    }
    return config
})

// An expired token signs the user out, so the pages can ask for a new sign-in.
axiosClient.interceptors.response.use(undefined, (err) => {
    if (err.response?.status === 401 && getSession()) {
        setSession(undefined)
    }
    return Promise.reject(err)
})

export default axiosClient
