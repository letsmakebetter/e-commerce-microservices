// Shapes follow docs/api-contracts/product-service-api.md (Product Service).
// Prices arrive as strings there; the API layer converts them to numbers.

export interface Deal {
    _id: string
    productId: string
    sku: string
    title: string
    thumbnail: string
    originalPrice: number
    dealPrice: number
    discountPercentage: number
    currency: string
}

export interface Product {
    _id: string
    title: string
    description: string
    price: number
    /** Only when this sku is on offer: the price that is charged. */
    dealPrice?: number
    currency: string
    rating: number
    stock?: number
    brand?: string
    thumbnail: string
    attributes?: { brand?: string }
    variants: { sku: string }[]
}
