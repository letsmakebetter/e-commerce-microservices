import deals from './deals'
import { Product } from '../types/product'

const ratings = [4.5, 4.3, 4.1, 4.6, 4.2, 3.9]

// Mock product catalog built from the mock deals.
const products: Product[] = deals.map((deal, index) => ({
    _id: deal.productId,
    title: deal.title,
    description: deal.title,
    price: deal.originalPrice,
    dealPrice: deal.dealPrice,
    currency: deal.currency,
    rating: ratings[index % ratings.length],
    stock: 10,
    brand: 'Demo Brand',
    thumbnail: deal.thumbnail,
    attributes: { brand: 'Demo Brand' },
    variants: [{ sku: deal.sku }],
}))

export default products
