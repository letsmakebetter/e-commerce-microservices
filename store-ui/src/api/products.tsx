import axiosClient, { apiUrl, useMocks } from './config'
import mockDeals from '../mocks/deals'
import mockProducts from '../mocks/products'
import { Deal, Product } from '../types/product'

const findMockProduct = (sku?: string) =>
    mockProducts.find((product) => product.variants.some((variant) => variant.sku === sku))

// The Product Service sends decimals as strings ("145.99").
const toNumber = (value: unknown) => (typeof value === 'number' ? value : parseFloat(String(value ?? '')) || 0)

// Seed data uses paths like "../assets/images/..."; the UI serves them from "/assets/...".
const assetPath = (path?: string) => (path ? path.replace(/^(\.\.\/)+/, '/') : '')

const toDeal = (raw: any): Deal => ({
    _id: String(raw._id),
    productId: String(raw.productId),
    sku: raw.sku,
    title: raw.title,
    thumbnail: assetPath(raw.thumbnail),
    originalPrice: toNumber(raw.originalPrice),
    dealPrice: toNumber(raw.dealPrice),
    discountPercentage: toNumber(raw.discountPercentage),
    currency: raw.currency ?? 'USD',
})

const toProduct = (raw: any): Product => ({
    ...raw,
    _id: String(raw._id),
    price: toNumber(raw.price),
    dealPrice: raw.dealPrice == null ? undefined : toNumber(raw.dealPrice),
    rating: toNumber(raw.rating),
    thumbnail: assetPath(raw.thumbnail),
    // Search results only carry the skus.
    variants: raw.variants ?? (raw.skus ?? []).map((sku: string) => ({ sku })),
})

export const getDeals = async (): Promise<Deal[]> => {
    if (useMocks) {
        return mockDeals
    }
    try {
        const response = await axiosClient.get(apiUrl + 'api/v1/deals')
        return (response.data?.data ?? []).map(toDeal)
    } catch (err) {
        console.error('Could not load deals', err)
        return []
    }
}

export interface ProductFilter {
    q?: string
    category?: string
}

/** Text search goes to Elasticsearch, browsing a category to the catalog. */
export const findProducts = async ({ q, category }: ProductFilter): Promise<Product[]> => {
    if (useMocks) {
        const text = q?.toLowerCase()
        return mockProducts.filter((product) => !text || product.title.toLowerCase().includes(text))
    }
    const [response, deals] = await Promise.all([
        axiosClient.get(apiUrl + (q ? 'api/v1/search' : 'api/v1/products'), {
            params: { q: q || undefined, category: category || undefined, limit: 50 },
        }),
        getDeals(),
    ])
    // The lists have no deal prices. A result opens the page of its first sku, so that price counts.
    return (response.data?.data ?? []).map(toProduct).map((product: Product) => ({
        ...product,
        dealPrice: deals.find(({ sku }) => sku === product.variants[0]?.sku)?.dealPrice,
    }))
}

const getProductByVariantSku = async (sku?: string): Promise<Product | undefined> => {
    if (useMocks) {
        return findMockProduct(sku)
    }
    try {
        const response = await axiosClient.get(apiUrl + 'api/v1/products/sku/' + encodeURIComponent(sku ?? ''))
        return response.data?.data ? toProduct(response.data.data) : undefined
    } catch (err) {
        console.error('Could not load product', err)
        return undefined
    }
}

export default getProductByVariantSku
