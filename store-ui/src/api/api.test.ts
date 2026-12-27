// The API layer against the real service contracts. axios answers from a stand-in gateway.
import axios, { AxiosRequestConfig } from 'axios';
import type { Cart } from '../types/cart';

type Handler = (config: AxiosRequestConfig) => { status?: number; data?: unknown } | undefined;

let handler: Handler;
let calls: { method?: string; url: string; data?: any; headers: any }[];
let api: {
    auth: typeof import('./auth');
    cart: typeof import('./cart');
    orders: typeof import('./orders');
    products: typeof import('./products');
    session: typeof import('./session');
    errors: typeof import('./errors');
};

beforeEach(() => {
    localStorage.clear();
    calls = [];
    handler = () => undefined;
    process.env.REACT_APP_USE_MOCKS = 'false';
    jest.isolateModules(() => {
        const client = require('./config').default;
        client.defaults.adapter = async (config: AxiosRequestConfig) => {
            const url = String(config.url).replace('http://localhost:4000', '');
            calls.push({ method: config.method, url, data: config.data && JSON.parse(config.data), headers: config.headers });
            const { status = 200, data = '' } = handler({ ...config, url }) ?? {};
            const response = { status, data, statusText: '', headers: {}, config };
            if (status >= 400) {
                throw Object.assign(new Error('failed'), { isAxiosError: true, config, response, toJSON: () => ({}) });
            }
            return response;
        };
        api = {
            auth: require('./auth'),
            cart: require('./cart'),
            orders: require('./orders'),
            products: require('./products'),
            session: require('./session'),
            errors: require('./errors'),
        };
    });
});

afterAll(() => {
    delete process.env.REACT_APP_USE_MOCKS;
});

const user = { id: '7', name: 'Ada', email: 'ada@example.com', mobile: '+905550000000' };
const item = (sku: string, quantity: number) => ({ productId: 'p', sku, title: sku, quantity, price: 10, currency: 'USD' });

test('signing in stores the session and moves the guest cart into the account', async () => {
    const guest = api.session.guestId();
    handler = ({ method, url, data }) => {
        if (url === '/api/v1/auth/login') return { data: { access_token: 'jwt', token_type: 'bearer' } };
        if (url === '/api/v1/users/me') return { data: user };
        if (method === 'get' && url === `/api/v1/cart/${guest}`) return { data: { customerId: guest, items: [item('a', 1), item('b', 2)] } };
        if (method === 'get' && url === '/api/v1/cart/user-7') return { data: { customerId: 'user-7', items: [item('a', 3)] } };
        if (method === 'post' && url === '/api/v1/cart') return { data: JSON.parse(data) };
        return undefined;
    };

    await api.auth.login('ada@example.com', 'secure-password');

    expect(api.session.customerId()).toBe('user-7');
    const saved = calls.find((call) => call.method === 'post' && call.url === '/api/v1/cart');
    expect(saved?.headers.Authorization).toBe('Bearer jwt');
    expect(saved?.data).toMatchObject({ customerId: 'user-7', items: [{ sku: 'a', quantity: 4 }, { sku: 'b', quantity: 2 }] });
    expect(calls[calls.length - 1]).toMatchObject({ method: 'delete', url: `/api/v1/cart/${guest}` });
});

test('a cart that cannot be loaded is not overwritten', async () => {
    handler = ({ method }) => (method === 'get' ? { status: 503 } : undefined);
    await expect(api.cart.default(item('a', 1))).rejects.toBeTruthy();
    expect(calls.map((call) => call.method)).toEqual(['get']);
});

test('an order sends only sku and quantity, with the idempotency key', async () => {
    handler = () => ({ status: 201, data: { id: 'o-1', status: 'PAID', total: '20.00', items: [{ sku: 'a', unitPrice: '10.00', lineTotal: '20.00', quantity: 2 }] } });
    const cart: Cart = { customerId: 'user-7', items: [item('a', 2)], total: 20, currency: 'USD' };

    const order = await api.orders.placeOrder(cart, 'pm_card_visa', 'key-1');

    expect(order.total).toBe(20);
    expect(calls[0]).toMatchObject({ url: '/api/v1/orders', data: { items: [{ sku: 'a', quantity: 2 }], paymentMethod: 'pm_card_visa' } });
    expect(calls[0].headers['Idempotency-Key']).toBe('key-1');
});

test('a repeated order that was declined before is not shown as paid', async () => {
    handler = () => ({ status: 200, data: { id: 'o-1', status: 'PAYMENT_FAILED', total: '20.00', failureReason: 'Your card was declined.', items: [] } });
    const cart: Cart = { customerId: 'user-7', items: [item('a', 2)], total: 20, currency: 'USD' };
    await expect(api.orders.placeOrder(cart, 'pm_card_visa', 'key-1')).rejects.toThrow('Your card was declined.');
});

test('an expired token signs the user out', async () => {
    api.session.setSession({ token: 'old', user });
    handler = () => ({ status: 401, data: { error: { code: 'UNAUTHENTICATED', message: 'A valid access token is required.' } } });
    await expect(api.orders.getOrders()).rejects.toBeTruthy();
    expect(api.session.getSession()).toBeUndefined();
});

test('search results, which only carry skus, can be opened', async () => {
    handler = () => ({ data: { data: [{ _id: '1', title: 'Pumps', price: 145.99, rating: 4.5, thumbnail: '../assets/a.jpg', skus: ['sku2441'] }] } });
    const [product] = await api.products.findProducts({ q: 'pumps' });
    expect(calls[0].url).toBe('/api/v1/search');
    expect(product).toMatchObject({ thumbnail: '/assets/a.jpg', variants: [{ sku: 'sku2441' }] });
    await api.products.findProducts({ category: 'Shoes' });
    expect(calls.map(({ url }) => url)).toContain('/api/v1/products');
});

test('the deal price of a product is read when there is one', async () => {
    const product = { _id: '1', title: 'Pumps', price: '145.99', rating: '4.5', variants: [{ sku: 'sku2441' }] };
    handler = () => ({ data: { data: { ...product, dealPrice: '109.49' } } });
    expect(await api.products.default('sku2441')).toMatchObject({ price: 145.99, dealPrice: 109.49 });
    handler = () => ({ data: { data: { ...product, dealPrice: null } } });
    expect((await api.products.default('sku2441'))?.dealPrice).toBeUndefined();
});

test('search results show the deal price of the sku they open', async () => {
    const found = [{ _id: '1', title: 'Pumps', price: '145.99', skus: ['sku2441', 'sku2442'] }, { _id: '2', title: 'Pens', price: '12.99', skus: ['sku9501', 'sku9500'] }];
    const deals = [{ sku: 'sku2441', dealPrice: '109.49' }, { sku: 'sku9500', dealPrice: '9.74' }];
    handler = (config) => ({ data: { data: config.url?.includes('/deals') ? deals : found } });
    const products = await api.products.findProducts({ q: 'p' });
    expect(products.map(({ dealPrice }) => dealPrice)).toEqual([109.49, undefined]);
});

test('an invoice has numbers instead of strings', async () => {
    handler = () => ({ data: { number: 'INV-2026-000001', status: 'PAID', total: '20.00', items: [{ sku: 'a', unitPrice: '10.00', lineTotal: '20.00', quantity: 2 }] } });
    const invoice = await api.orders.getInvoice('o-1');
    expect(calls[0].url).toBe('/api/v1/orders/o-1/invoice');
    expect(invoice).toMatchObject({ number: 'INV-2026-000001', total: 20, items: [{ unitPrice: 10, lineTotal: 20 }] });
});

test('error messages of every service are readable', () => {
    const error = (data: unknown) => ({ isAxiosError: true, response: { status: 400, data } });
    expect(axios.isAxiosError(error({}))).toBe(true);
    expect(api.errors.errorMessage(error({ error: { code: 'CONFLICT', message: 'Out of stock' } }))).toBe('Out of stock');
    const details = [{ field: 'email', message: 'Invalid email' }];
    expect(api.errors.errorMessage(error({ error: { code: 'VALIDATION_ERROR', message: 'Request validation failed', details } }))).toBe('email: Invalid email');
    expect(api.errors.errorMessage(error({ error: { message: 'Card declined', details: { orderId: 'o-1' } } }))).toBe('Card declined');
    expect(api.errors.errorMessage(error('<html>'), 'Fallback')).toBe('Fallback');
});
