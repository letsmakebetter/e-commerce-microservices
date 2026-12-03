import mockDeals from '../mocks/deals'
import mockProducts from '../mocks/products'
import { Deal, Product } from '../types/product'

// Mock implementation; will be connected to the Product Catalog API later.
export const getDeals = async (): Promise<Deal[]> => mockDeals

const getProductByVariantSku = async (sku?: string): Promise<Product | undefined> =>
    mockProducts.find((product) => product.variants.some((variant) => variant.sku === sku))

export default getProductByVariantSku
