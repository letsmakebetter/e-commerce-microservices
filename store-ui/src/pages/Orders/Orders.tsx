import { useEffect, useState } from 'react';
import { Navigate, useNavigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Chip from '@mui/material/Chip';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { errorMessage } from '../../api/errors';
import { cancelOrder, getOrders } from '../../api/orders';
import useSession from '../../components/layout/useSession';
import { Order, OrderStatus } from '../../types/order';

const STATUS: Record<OrderStatus, { label: string; color: 'success' | 'warning' | 'error' | 'default' }> = {
    PAID: { label: 'Paid', color: 'success' },
    PENDING_PAYMENT: { label: 'Waiting for payment', color: 'warning' },
    PAYMENT_FAILED: { label: 'Payment failed', color: 'error' },
    CANCELLED: { label: 'Cancelled', color: 'default' },
};

/** A refunded order keeps its invoice; an order whose payment failed never had one. */
const wasPaid = ({ status, failureReason }: Order) =>
    status === 'PAID' || (status === 'CANCELLED' && !failureReason);

const Orders = () => {
    const session = useSession();
    const navigate = useNavigate();
    const [orders, setOrders] = useState<Order[] | undefined>();
    const [error, setError] = useState<string | null>(null);
    const [cancelling, setCancelling] = useState<string | null>(null);
    const userId = session?.user.id;

    useEffect(() => {
        if (userId !== undefined) {
            getOrders().then(setOrders).catch((err) => setError(errorMessage(err, 'Could not load your orders.')));
        }
    }, [userId]);

    if (!session) {
        return <Navigate to="/login?next=/orders" replace />;
    }

    const cancel = async (id: string) => {
        setCancelling(id);
        setError(null);
        try {
            const cancelled = await cancelOrder(id);
            setOrders((current) => current?.map((order) => (order.id === id ? cancelled : order)));
        } catch (err) {
            setError(errorMessage(err, 'The order could not be cancelled.'));
        } finally {
            setCancelling(null);
        }
    };

    return (
        <Box sx={{ p: 1 }}>
            <Typography variant="h6" component="h1" sx={{ p: 1, color: 'text.primary' }}>My orders</Typography>
            {error && <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>}
            {!orders && !error && <Typography sx={{ p: 1, color: 'text.primary' }}>Loading orders...</Typography>}
            {orders?.length === 0 && <Typography sx={{ p: 1 }} color="text.secondary">You have no orders yet.</Typography>}
            {orders?.map((order) => (
                <Paper key={order.id} elevation={3} sx={{ p: 2, mb: 1 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <Box>
                            <Typography>{new Date(order.createdAt).toLocaleString()}</Typography>
                            <Typography variant="body2" color="text.secondary">{order.id}</Typography>
                        </Box>
                        <Chip label={STATUS[order.status]?.label ?? order.status} color={STATUS[order.status]?.color ?? 'default'} />
                    </Box>
                    {order.items.map((item) => (
                        <Typography key={item.sku}>{item.quantity} x {item.title}: $ {item.lineTotal.toFixed(2)}</Typography>
                    ))}
                    <Box sx={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', mt: 1 }}>
                        <Typography variant="h6">$ {order.total.toFixed(2)}</Typography>
                        <Box>
                            {wasPaid(order) && (
                                <Button onClick={() => navigate(`/orders/${order.id}/invoice`)}>Invoice</Button>
                            )}
                            {order.status === 'PAID' && (
                                <Button color="error" disabled={cancelling === order.id} onClick={() => cancel(order.id)}>
                                    Cancel and refund
                                </Button>
                            )}
                        </Box>
                    </Box>
                </Paper>
            ))}
        </Box>
    );
};

export default Orders;
