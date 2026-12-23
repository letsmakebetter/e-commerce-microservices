import { useEffect, useRef, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import axios from 'axios';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import FormControlLabel from '@mui/material/FormControlLabel';
import Paper from '@mui/material/Paper';
import Radio from '@mui/material/Radio';
import RadioGroup from '@mui/material/RadioGroup';
import Typography from '@mui/material/Typography';
import PaidIcon from '@mui/icons-material/Paid';
import { clearCart, getCart } from '../../api/cart';
import { errorMessage } from '../../api/errors';
import { placeOrder } from '../../api/orders';
import { randomId } from '../../api/session';
import useSession from '../../components/layout/useSession';
import { Cart } from '../../types/cart';
import { Order } from '../../types/order';

// Payments run in test mode: these are Stripe's test cards, no real card is asked for.
const CARDS = [
    { id: 'pm_card_visa', label: 'Test Visa (payment succeeds)' },
    { id: 'pm_card_chargeDeclined', label: 'Test card that is declined' },
];

const Checkout = () => {
    const navigate = useNavigate();
    const session = useSession();
    const [cart, setCart] = useState<Cart | undefined>();
    const [card, setCard] = useState(CARDS[0].id);
    const [order, setOrder] = useState<Order | undefined>();
    const [error, setError] = useState<string | null>(null);
    const [sending, setSending] = useState(false);
    const idempotencyKey = useRef(randomId());
    const userId = session?.user.id;

    useEffect(() => {
        if (userId !== undefined) {
            getCart().then(setCart).catch((err) => setError(errorMessage(err, 'Could not load your cart.')));
        }
    }, [userId]);

    if (!session) {
        return <Navigate to="/login?next=/checkout" replace />;
    }

    if (order) {
        return (
            <Box sx={{ p: 1 }}>
                <Paper elevation={3} sx={{ p: 2 }}>
                    <Alert severity="success">Thank you! Your order is paid.</Alert>
                    <Typography sx={{ mt: 2 }}>Order number: {order.id}</Typography>
                    <Typography>Total: $ {order.total.toFixed(2)}</Typography>
                    <Button sx={{ mt: 2, mr: 1 }} variant="contained" onClick={() => navigate('/orders')}>My orders</Button>
                    <Button sx={{ mt: 2 }} onClick={() => navigate('/')}>Continue shopping</Button>
                </Paper>
            </Box>
        );
    }

    const pay = async () => {
        if (!cart) {
            return;
        }
        setSending(true);
        setError(null);
        try {
            const placed = await placeOrder(cart, card, idempotencyKey.current);
            setOrder(placed);
            // The order is paid; a cart that could not be cleared must not look like a failed order.
            clearCart().catch((err) => console.error('Could not clear the cart', err));
        } catch (err) {
            setError(errorMessage(err, 'The order could not be placed. Please try again.'));
            // Without an answer the order may exist: keep the key, so trying again cannot pay twice.
            const unanswered = axios.isAxiosError(err) && (!err.response || err.response.status >= 500);
            if (!unanswered) {
                idempotencyKey.current = randomId();
            }
        } finally {
            setSending(false);
        }
    };

    const items = cart?.items ?? [];

    return (
        <Box sx={{ p: 1 }}>
            <Paper elevation={3} sx={{ p: 2 }}>
                <Typography variant="h6" component="h1">Checkout</Typography>
                {error && <Alert severity="error" sx={{ my: 1 }}>{error}</Alert>}
                {!cart && !error && <Typography>Loading cart...</Typography>}
                {cart && items.length === 0 && (
                    <>
                        <Typography color="text.secondary">Your cart is empty.</Typography>
                        <Button sx={{ mt: 1 }} onClick={() => navigate('/')}>Continue shopping</Button>
                    </>
                )}
                {items.map((item) => (
                    <Box key={item.sku} sx={{ display: 'flex', justifyContent: 'space-between', py: 1 }}>
                        <Typography>{item.quantity} x {item.title}</Typography>
                        <Typography>$ {(item.price * item.quantity).toFixed(2)}</Typography>
                    </Box>
                ))}
                {cart && items.length > 0 && (
                    <>
                        <Typography variant="h6" sx={{ textAlign: 'right' }}>Total: $ {cart.total.toFixed(2)}</Typography>
                        <Typography sx={{ mt: 2 }} id="payment-label">Payment (test mode, no real money)</Typography>
                        <RadioGroup aria-labelledby="payment-label" value={card} onChange={(e) => setCard(e.target.value)}>
                            {CARDS.map(({ id, label }) => (
                                <FormControlLabel key={id} value={id} control={<Radio />} label={label} />
                            ))}
                        </RadioGroup>
                        <Button sx={{ mt: 1 }} variant="contained" startIcon={<PaidIcon />} disabled={sending} onClick={pay}>
                            {sending ? 'Paying...' : 'Pay and place order'}
                        </Button>
                    </>
                )}
            </Paper>
        </Box>
    );
};

export default Checkout;
