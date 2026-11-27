import mockDeals from '../mocks/deals'
import { Deal } from '../types/product'

// Mock implementation; will be connected to the Product Catalog API later.
export const getDeals = async (): Promise<Deal[]> => mockDeals
