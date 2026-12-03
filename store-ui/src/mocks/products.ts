import deals from './deals'
import { Product } from '../types/product'

// Mock product catalog built from the mock deals.
const products: Product[] = deals.map((deal, index) => ({
    _id: `product-${index + 1}`,
    title: deal.name,
    description: deal.shortDescription,
    price: deal.price,
    currency: 'USD',
    rating: deal.rating,
    thumbnail: deal.thumbnail,
    attributes: { brand: 'Demo Brand' },
    variants: [{ sku: deal.variantSku }],
}))

export default products
