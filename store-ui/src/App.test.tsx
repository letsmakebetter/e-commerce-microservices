import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter } from 'react-router-dom';
import App from './App';

// Runs in mock mode: no backend is needed.
const open = (path: string) =>
    render(
        <MemoryRouter initialEntries={[path]}>
            <App />
        </MemoryRouter>
    );

beforeEach(() => localStorage.clear());

test('a guest buys a product: cart, sign in, declined card, payment, order list, invoice, cancel', async () => {
    open('/product/SHOE-RUN-42');
    // On offer: the deal price counts, the normal price is crossed out.
    expect(await screen.findByText('$ 59.99')).toBeInTheDocument();
    expect(screen.getByText('$ 79.99')).toBeInTheDocument();
    userEvent.click(await screen.findByRole('button', { name: /add to cart/i }));

    expect(await screen.findByText('Shopping Cart')).toBeInTheDocument();
    userEvent.click(await screen.findByRole('button', { name: /checkout/i }));

    // Checkout asks for an account and comes back to it.
    userEvent.type(await screen.findByLabelText(/e-mail/i), 'ada@example.com');
    userEvent.type(screen.getByLabelText(/password/i), 'secure-password');
    userEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    // The guest's cart came along.
    expect(await screen.findByText(/1 x lightweight running shoes/i)).toBeInTheDocument();
    userEvent.click(screen.getByLabelText(/declined/i));
    userEvent.click(screen.getByRole('button', { name: /pay and place order/i }));
    expect(await screen.findByText('Your card was declined.')).toBeInTheDocument();

    userEvent.click(screen.getByLabelText(/test visa/i));
    userEvent.click(screen.getByRole('button', { name: /pay and place order/i }));
    expect(await screen.findByText(/your order is paid/i)).toBeInTheDocument();

    userEvent.click(screen.getByRole('button', { name: /my orders/i }));
    expect(await screen.findByText('Paid')).toBeInTheDocument();
    expect(screen.getByText('Payment failed')).toBeInTheDocument();
    // Only the paid order has an invoice.
    userEvent.click(screen.getByRole('button', { name: 'Invoice' }));
    expect(await screen.findByText('INV-DEMO-000001')).toBeInTheDocument();
    expect(screen.getByText('Total: $ 59.99')).toBeInTheDocument();
    userEvent.click(screen.getByRole('button', { name: /my orders/i }));

    userEvent.click(await screen.findByRole('button', { name: /cancel and refund/i }));
    expect(await screen.findByText('Cancelled')).toBeInTheDocument();
});

test('the search box finds products', async () => {
    open('/');
    userEvent.type(screen.getByRole('textbox', { name: 'search' }), 'smartphone{enter}');
    expect(await screen.findByText('Results for "smartphone"')).toBeInTheDocument();
    expect(await screen.findByText(/128 GB smartphone/i)).toBeInTheDocument();
    expect(screen.queryByText(/running shoes/i)).not.toBeInTheDocument();
});

test('orders are only shown after signing in', async () => {
    open('/orders');
    expect(await screen.findByRole('heading', { name: 'Sign in' })).toBeInTheDocument();
});
