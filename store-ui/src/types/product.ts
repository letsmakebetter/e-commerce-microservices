export interface Deal {
    dealId: string
    variantSku: string
    name: string
    shortDescription: string
    thumbnail: string
    price: number
    rating: number
}

export interface Product {
    _id: string
    title: string
    description: string
    price: number
    currency: string
    rating: number
    thumbnail: string
    attributes?: { brand?: string }
    variants: { sku: string }[]
}
