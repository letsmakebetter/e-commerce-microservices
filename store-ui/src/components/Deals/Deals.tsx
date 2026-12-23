import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import Card from '@mui/material/Card';
import CardContent from '@mui/material/CardContent';
import CardActions from '@mui/material/CardActions';
import Typography from '@mui/material/Typography';
import Box from '@mui/material/Box';
import Grid from '@mui/material/Grid';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Link from '@mui/material/Link';
import { getDeals } from '../../api/products';
import { Deal } from '../../types/product';

const Deals = () => {
    const navigate = useNavigate();
    const [deals, setDeals] = useState<Deal[]>([]);

    // run on load
    useEffect(() => {
        getDeals().then(setDeals);
    }, []);

    return (
        <Paper elevation={3} sx={{ pl: 2, pb: 2 }}>
            <Typography variant="h6" sx={{ p: 1, color: 'text.primary' }}>Deals of the Day</Typography>
            <Grid container spacing={2}>
                {deals.slice(0, 5).map((deal) => (
                    <Grid item key={deal._id}>
                        <Link component="button" onClick={() => navigate('/product/' + deal.sku)} underline="none">
                            <Card sx={{ width: 250, height: 290 }}>
                                <Box><img src={deal.thumbnail} height="150" alt={deal.title}></img></Box>
                                <CardContent sx={{ height: 50 }}>
                                    <Typography color="text.secondary">
                                        {deal.title}
                                    </Typography>
                                </CardContent>
                                <CardActions>
                                    <Grid container>
                                        <Grid item xs={9} sx={{ whiteSpace: 'nowrap', display: 'flex', justifyContent: 'flex-start', alignItems: 'baseline' }}>
                                            <Typography variant="h6">$ {deal.dealPrice.toFixed(2)}</Typography>
                                            <Typography variant="body2" color="text.secondary" sx={{ ml: 1, textDecoration: 'line-through' }}>
                                                $ {deal.originalPrice.toFixed(2)}
                                            </Typography>
                                        </Grid>
                                        <Grid item xs={3} sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                                            <Chip color="error" size="small" label={`-${deal.discountPercentage}%`} />
                                        </Grid>
                                    </Grid>
                                </CardActions>
                            </Card>
                        </Link>
                    </Grid>
                ))}
            </Grid>
        </Paper>
    )
}

export default Deals
