import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import PaidIcon from '@mui/icons-material/Paid';
import { getCart } from '../../api/cart';
import { Cart as CartModel } from '../../types/cart';

const Cart = () => {
    const navigate = useNavigate();
    const [cart, setCart] = useState<CartModel | undefined>();

    // run on load
    useEffect(() => {
        getCart().then(setCart)
    }, [])

    const items = cart?.items ?? [];

    return (
        <Box sx={{ p: 1 }}>
            <Paper elevation={3} sx={{ p: 1 }}>
                <Typography variant="h6" sx={{ p: 1 }}>Shopping Cart</Typography>
                {items.length === 0 && (
                    <Box sx={{ p: 1 }}>
                        <Typography color="text.secondary">Your cart is empty.</Typography>
                        <Button sx={{ mt: 1 }} onClick={() => navigate('/')}>Continue shopping</Button>
                    </Box>
                )}
                {items.map((item) => (
                    <Grid container key={item.sku} direction="row" alignItems="center" sx={{ p: 1 }}>
                        <Grid item xs={6}>
                            <Typography>{item.title}</Typography>
                        </Grid>
                        <Grid item xs={3}>
                            <Typography>Quantity: {item.quantity}</Typography>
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
                            <Button variant="contained" startIcon={<PaidIcon />}>Checkout</Button>
                        </Grid>
                    </Grid>
                )}
            </Paper>
        </Box>
    )
}

export default Cart
