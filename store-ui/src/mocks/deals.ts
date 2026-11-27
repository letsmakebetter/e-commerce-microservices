import { Deal } from '../types/product'

// Mock data used until the Product Catalog service is available.
const deals: Deal[] = [
    { dealId: 'deal-1', variantSku: 'SHOE-RUN-42', name: 'Running Shoes', shortDescription: 'Lightweight running shoes', thumbnail: '/assets/images/deals/shoes.jpg', price: 59.99, rating: 4.5 },
    { dealId: 'deal-2', variantSku: 'PHONE-X-128', name: 'Smartphone', shortDescription: '128 GB smartphone with 6.5" display', thumbnail: '/assets/images/deals/mobile.webp', price: 299.0, rating: 4.3 },
    { dealId: 'deal-3', variantSku: 'OVEN-MW-20L', name: 'Microwave Oven', shortDescription: '20 L microwave oven with grill', thumbnail: '/assets/images/deals/oven.webp', price: 89.5, rating: 4.1 },
    { dealId: 'deal-4', variantSku: 'PEN-SET-10', name: 'Pen Set', shortDescription: 'Set of 10 gel pens', thumbnail: '/assets/images/deals/pens.webp', price: 7.99, rating: 4.6 },
    { dealId: 'deal-5', variantSku: 'KURTA-M-BLUE', name: 'Cotton Kurta', shortDescription: 'Blue cotton kurta, size M', thumbnail: '/assets/images/deals/kurtha.webp', price: 24.0, rating: 4.2 },
    { dealId: 'deal-6', variantSku: 'SLIP-42', name: 'Slippers', shortDescription: 'Comfort slippers, size 42', thumbnail: '/assets/images/deals/slippers.webp', price: 12.5, rating: 3.9 },
]

export default deals
