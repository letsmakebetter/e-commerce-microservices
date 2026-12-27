import { useEffect, useState } from 'react';
import { useNavigate, useSearchParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Card from '@mui/material/Card';
import CardActionArea from '@mui/material/CardActionArea';
import CardContent from '@mui/material/CardContent';
import Grid from '@mui/material/Grid';
import Typography from '@mui/material/Typography';
import { errorMessage } from '../../api/errors';
import { findProducts } from '../../api/products';
import { Product } from '../../types/product';

const Search = () => {
    const navigate = useNavigate();
    const [params] = useSearchParams();
    const q = params.get('q') ?? '';
    const category = params.get('category') ?? '';
    const [products, setProducts] = useState<Product[] | undefined>();
    const [error, setError] = useState<string | null>(null);

    useEffect(() => {
        let current = true; // an older, slower answer must not replace a newer one
        setProducts(undefined);
        setError(null);
        findProducts({ q, category })
            .then((found) => current && setProducts(found))
            .catch((err) => current && setError(errorMessage(err, 'The search is not available right now.')));
        return () => { current = false; };
    }, [q, category]);

    const title = q ? `Results for "${q}"` : category || 'All products';

    return (
        <Box sx={{ p: 2 }}>
            <Typography variant="h6" component="h1" sx={{ pb: 1, color: 'text.primary' }}>{title}</Typography>
            {error && <Alert severity="error">{error}</Alert>}
            {!products && !error && <Typography color="text.primary">Loading products...</Typography>}
            {products?.length === 0 && <Typography color="text.secondary">No products found.</Typography>}
            <Grid container spacing={2}>
                {products?.map((product) => (
                    <Grid item key={product._id}>
                        <Card sx={{ width: 250, height: 290 }}>
                            <CardActionArea sx={{ height: '100%' }} onClick={() => navigate('/product/' + encodeURIComponent(product.variants[0]?.sku ?? ''))}>
                                <Box sx={{ textAlign: 'center' }}><img src={product.thumbnail} height="150" alt="" /></Box>
                                <CardContent>
                                    <Typography color="text.secondary">{product.title}</Typography>
                                    <Typography variant="h6">
                                        $ {(product.dealPrice ?? product.price).toFixed(2)}
                                        {product.dealPrice !== undefined && (
                                            <Typography component="span" color="text.secondary" sx={{ ml: 1, textDecoration: 'line-through' }}>
                                                $ {product.price.toFixed(2)}
                                            </Typography>
                                        )}
                                    </Typography>
                                    {product.stock === 0 && <Typography variant="body2" color="error">Out of stock</Typography>}
                                </CardContent>
                            </CardActionArea>
                        </Card>
                    </Grid>
                ))}
            </Grid>
        </Box>
    );
};

export default Search;
