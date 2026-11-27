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
import StarIcon from '@mui/icons-material/Star';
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
                    <Grid item key={deal.dealId}>
                        <Link component="button" onClick={() => navigate('/product/' + deal.variantSku)} underline="none">
                            <Card sx={{ width: 250, height: 290 }}>
                                <Box><img src={deal.thumbnail} height="150" alt={deal.name}></img></Box>
                                <CardContent sx={{ height: 50 }}>
                                    <Typography color="text.secondary">
                                        {deal.shortDescription}
                                    </Typography>
                                </CardContent>
                                <CardActions>
                                    <Grid container>
                                        <Grid item xs={6} sx={{ p: 1, display: 'flex', justifyContent: 'flex-start' }}>
                                            <Typography variant="h6">$ {deal.price}</Typography>
                                        </Grid>
                                        <Grid item xs={6} sx={{ display: 'flex', justifyContent: 'flex-end', alignItems: 'center' }}>
                                            <Chip icon={<StarIcon />} label={deal.rating} />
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
