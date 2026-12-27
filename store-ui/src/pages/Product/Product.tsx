import * as React from 'react';
import { useParams, useNavigate } from "react-router-dom";
import getProductByVariantSku from "../../api/products"
import addToCart from "../../api/cart"
import { errorMessage } from "../../api/errors"
import { Product as ProductModel } from '../../types/product';
import Paper from '@mui/material/Paper';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import Button from '@mui/material/Button';
import Alert from '@mui/material/Alert';
import Chip from '@mui/material/Chip';
import IconButton from '@mui/material/IconButton';
import TextField from '@mui/material/TextField';
import StarIcon from '@mui/icons-material/Star';
import ShoppingCartIcon from '@mui/icons-material/ShoppingCart';
import PaidIcon from '@mui/icons-material/Paid';
import RemoveCircleIcon from '@mui/icons-material/RemoveCircle';
import AddCircleIcon from '@mui/icons-material/AddCircle';

const Product = () => {
    const { id } = useParams()
    const navigate = useNavigate();

    const [product, setProduct] = React.useState<ProductModel | undefined>()
    const [loading, setLoading] = React.useState(true)
    const [quantity, setQuantity] = React.useState<number>(1);
    const [error, setError] = React.useState<string | null>(null)

    const changeQuantity = (value: number) => setQuantity(Math.min(100, Math.max(1, Math.floor(value) || 1)));

    // run on load
    React.useEffect(() => {
        setLoading(true)
        getProductByVariantSku(id).then((result) => {
            setProduct(result)
            setLoading(false)
        })
    }, [id])

    if (loading) {
        return <Box sx={{ p: 2 }}><Typography>Loading product...</Typography></Box>
    }
    if (!product) {
        return <Box sx={{ p: 2 }}><Typography>Product not found.</Typography></Box>
    }

    const soldOut = product.stock === 0
    const price = product.dealPrice ?? product.price

    const handleAddToCart = async (nextPage: string) => {
        try {
            await addToCart({
                productId: product._id,
                sku: id ?? product.variants[0]?.sku ?? '',
                title: product.title,
                quantity,
                price,
                currency: product.currency
            })
            navigate(nextPage)
        } catch (err) {
            setError(errorMessage(err, 'Could not add the product to your cart.'))
        }
    }

    return (
        <Box sx={{ p: 1 }}>
            <Paper elevation={3}>
                <Grid container>
                    <Grid item xs={4} sx={{ p: 2 }}>
                        <Grid container direction="column" justifyContent="center" alignItems="center">
                            <Grid item>
                                <Typography variant="h5">{product.title}</Typography>
                            </Grid>
                            <Grid item>
                                <img src={product.thumbnail} width="200" alt={product.title}></img>
                            </Grid>
                        </Grid>
                    </Grid>
                    <Grid item xs={8}>
                        <Grid container direction="column">
                            <Grid item sx={{ p: 1 }}>
                                <Typography variant="h6">{product.attributes?.brand}</Typography>
                            </Grid>
                            <Grid item sx={{ p: 1 }}>
                                <Typography>{product.description}</Typography>
                            </Grid>
                            <Grid item sx={{ p: 1 }}>
                                <Typography variant="h6" component="span">$ {price.toFixed(2)}</Typography>
                                {price < product.price && (
                                    <Typography component="span" color="text.secondary" sx={{ ml: 1, textDecoration: 'line-through' }}>
                                        $ {product.price.toFixed(2)}
                                    </Typography>
                                )}
                            </Grid>
                            <Grid item sx={{ p: 1 }}>
                                Rating&nbsp;&nbsp;<Chip icon={<StarIcon />} label={product.rating} />
                            </Grid>
                            <Grid item sx={{ p: 1 }}>
                                <IconButton color="primary" aria-label="decrement" onClick={() => changeQuantity(quantity - 1)}>
                                    <RemoveCircleIcon />
                                </IconButton>
                                <TextField
                                    sx={{ width: '8ch' }}
                                    required
                                    id="quantity"
                                    label="Quantity"
                                    size="small"
                                    onChange={(e) => changeQuantity(Number(e.target.value))}
                                    value={quantity}
                                />
                                <IconButton color="primary" aria-label="increment" onClick={() => changeQuantity(quantity + 1)}>
                                    <AddCircleIcon />
                                </IconButton>
                            </Grid>
                            {soldOut && <Grid item sx={{ p: 1 }}><Alert severity="warning">Out of stock</Alert></Grid>}
                            {error && <Grid item sx={{ p: 1 }}><Alert severity="error">{error}</Alert></Grid>}
                            <Grid item sx={{ p: 1 }}>
                                <Grid container direction="row">
                                    <Grid item sx={{ p: 1 }}>
                                        <Button variant="outlined" startIcon={<PaidIcon />} disabled={soldOut} onClick={() => handleAddToCart('/checkout')}>Buy Now</Button>
                                    </Grid>
                                    <Grid item sx={{ p: 1 }}>
                                        <Button variant="contained" startIcon={<ShoppingCartIcon />} disabled={soldOut} onClick={() => handleAddToCart('/cart')}>Add to Cart</Button>
                                    </Grid>
                                </Grid>
                            </Grid>
                        </Grid>
                    </Grid>
                </Grid>
            </Paper>
        </Box>
    )
}

export default Product
