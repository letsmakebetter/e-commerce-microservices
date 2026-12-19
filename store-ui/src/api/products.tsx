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
    rating: toNumber(raw.rating),
    thumbnail: assetPath(raw.thumbnail),
    variants: raw.variants ?? [],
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
