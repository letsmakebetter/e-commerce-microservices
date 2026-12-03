import axios from "axios"

const axiosClient = axios.create({
    timeout: 5000,
    headers: {
        'Content-Type': 'application/json',
        'Accept': 'application/json'
    }
})

export const productsUrl = process.env.REACT_APP_PRODUCTS_URL_BASE || 'http://localhost:5000/'
export const cartUrl = process.env.REACT_APP_CART_URL_BASE || 'http://localhost:8080/'

// Mock data is used unless REACT_APP_USE_MOCKS=false is set.
export const useMocks = process.env.REACT_APP_USE_MOCKS !== 'false'

export default axiosClient
