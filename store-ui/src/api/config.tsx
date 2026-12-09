import axios from "axios"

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

export default axiosClient
