import { Deal } from '../types/product'

// Mock data used when REACT_APP_USE_MOCKS is not false.
const deals: Deal[] = [
    { _id: 'deal-1', productId: 'product-1', sku: 'SHOE-RUN-42', title: 'Lightweight running shoes', thumbnail: '/assets/images/deals/shoes.jpg', originalPrice: 79.99, dealPrice: 59.99, discountPercentage: 25, currency: 'USD' },
    { _id: 'deal-2', productId: 'product-2', sku: 'PHONE-X-128', title: '128 GB smartphone with 6.5" display', thumbnail: '/assets/images/deals/mobile.webp', originalPrice: 349.0, dealPrice: 299.0, discountPercentage: 14, currency: 'USD' },
    { _id: 'deal-3', productId: 'product-3', sku: 'OVEN-MW-20L', title: '20 L microwave oven with grill', thumbnail: '/assets/images/deals/oven.webp', originalPrice: 109.5, dealPrice: 89.5, discountPercentage: 18, currency: 'USD' },
    { _id: 'deal-4', productId: 'product-4', sku: 'PEN-SET-10', title: 'Set of 10 gel pens', thumbnail: '/assets/images/deals/pens.webp', originalPrice: 9.99, dealPrice: 7.99, discountPercentage: 20, currency: 'USD' },
    { _id: 'deal-5', productId: 'product-5', sku: 'KURTA-M-BLUE', title: 'Blue cotton kurta, size M', thumbnail: '/assets/images/deals/kurtha.webp', originalPrice: 32.0, dealPrice: 24.0, discountPercentage: 25, currency: 'USD' },
    { _id: 'deal-6', productId: 'product-6', sku: 'SLIP-42', title: 'Comfort slippers, size 42', thumbnail: '/assets/images/deals/slippers.webp', originalPrice: 15.0, dealPrice: 12.5, discountPercentage: 17, currency: 'USD' },
]

export default deals
