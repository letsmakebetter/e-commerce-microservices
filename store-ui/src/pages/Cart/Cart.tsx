import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import IconButton from '@mui/material/IconButton';
import PaidIcon from '@mui/icons-material/Paid';
import RemoveCircleIcon from '@mui/icons-material/RemoveCircle';
import AddCircleIcon from '@mui/icons-material/AddCircle';
import DeleteIcon from '@mui/icons-material/Delete';
import { getCart, updateQuantity } from '../../api/cart';
import { Cart as CartModel } from '../../types/cart';

const Cart = () => {
    const navigate = useNavigate();
    const [cart, setCart] = useState<CartModel | undefined>();
    const [loading, setLoading] = useState(true);
    const [error, setError] = useState<string | null>(null);

    // run on load
    useEffect(() => {
        getCart()
            .then(setCart)
            .catch(() => setError('Could not load your cart.'))
            .finally(() => setLoading(false))
    }, [])

    const changeQuantity = async (sku: string, quantity: number) => {
        try {
            setCart(await updateQuantity(sku, quantity))
            setError(null)
        } catch {
            setError('Could not update the cart. Please try again.')
        }
    }

    const items = cart?.items ?? [];

    if (loading) {
        return <Box sx={{ p: 2 }}><Typography>Loading cart...</Typography></Box>
    }

    return (
        <Box sx={{ p: 1 }}>
            <Paper elevation={3} sx={{ p: 1 }}>
                <Typography variant="h6" sx={{ p: 1 }}>Shopping Cart</Typography>
                {error && <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>}
                {items.length === 0 && (
                    <Box sx={{ p: 1 }}>
                        <Typography color="text.secondary">Your cart is empty.</Typography>
                        <Button sx={{ mt: 1 }} onClick={() => navigate('/')}>Continue shopping</Button>
                    </Box>
                )}
                {items.map((item) => (
                    <Grid container key={item.sku} direction="row" alignItems="center" sx={{ p: 1 }}>
                        <Grid item xs={5}>
                            <Typography>{item.title}</Typography>
                        </Grid>
                        <Grid item xs={4} sx={{ display: 'flex', alignItems: 'center' }}>
                            <IconButton color="primary" aria-label="decrease quantity"
                                onClick={() => changeQuantity(item.sku, item.quantity - 1)}>
                                <RemoveCircleIcon />
                            </IconButton>
                            <Typography sx={{ px: 1 }}>{item.quantity}</Typography>
                            <IconButton color="primary" aria-label="increase quantity"
                                onClick={() => changeQuantity(item.sku, item.quantity + 1)}>
                                <AddCircleIcon />
                            </IconButton>
                            <IconButton aria-label="remove item" onClick={() => changeQuantity(item.sku, 0)}>
                                <DeleteIcon />
                            </IconButton>
                        </Grid>
                        <Grid item xs={3} sx={{ textAlign: 'right' }}>
                            <Typography>$ {(item.price * item.quantity).toFixed(2)}</Typography>
                        </Grid>
                    </Grid>
                ))}
                {items.length > 0 && (
                    <Grid container alignItems="center" sx={{ p: 1 }}>
                        <Grid item xs={6}>
                            <Typography variant="h6">Total: $ {(cart?.total ?? 0).toFixed(2)}</Typography>
                        </Grid>
                        <Grid item xs={6} sx={{ display: 'flex', justifyContent: 'flex-end' }}>
                            <Button variant="contained" startIcon={<PaidIcon />} onClick={() => navigate('/checkout')}>Checkout</Button>
                        </Grid>
                    </Grid>
                )}
            </Paper>
        </Box>
    )
}

export default Cart
