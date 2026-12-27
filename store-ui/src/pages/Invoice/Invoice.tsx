import { useEffect, useState } from 'react';
import { Navigate, useNavigate, useParams } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Button from '@mui/material/Button';
import Paper from '@mui/material/Paper';
import Table from '@mui/material/Table';
import TableBody from '@mui/material/TableBody';
import TableCell from '@mui/material/TableCell';
import TableHead from '@mui/material/TableHead';
import TableRow from '@mui/material/TableRow';
import Typography from '@mui/material/Typography';
import { errorMessage } from '../../api/errors';
import { getInvoice } from '../../api/orders';
import useSession from '../../components/layout/useSession';
import { Invoice as InvoiceModel } from '../../types/order';

const Invoice = () => {
    const { id = '' } = useParams();
    const navigate = useNavigate();
    const session = useSession();
    const [invoice, setInvoice] = useState<InvoiceModel | undefined>();
    const [error, setError] = useState<string | null>(null);
    const userId = session?.user.id;

    useEffect(() => {
        if (userId !== undefined) {
            getInvoice(id).then(setInvoice).catch((err) => setError(errorMessage(err, 'Could not load the invoice.')));
        }
    }, [id, userId]);

    if (!session) {
        return <Navigate to={`/login?next=${encodeURIComponent(`/orders/${id}/invoice`)}`} replace />;
    }

    return (
        <Box sx={{ p: 1 }}>
            {error && <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>}
            {!invoice && !error && <Typography sx={{ p: 1, color: 'text.primary' }}>Loading invoice...</Typography>}
            {invoice && (
                <Paper elevation={3} sx={{ p: 3 }}>
                    <Box sx={{ display: 'flex', justifyContent: 'space-between' }}>
                        <Box>
                            <Typography variant="h5" component="h1">Invoice</Typography>
                            <Typography>{invoice.number}</Typography>
                            <Typography color="text.secondary">{new Date(invoice.issuedAt).toLocaleDateString()}</Typography>
                        </Box>
                        <Box sx={{ textAlign: 'right' }}>
                            <Typography>{session.user.name}</Typography>
                            <Typography color="text.secondary">{session.user.email}</Typography>
                        </Box>
                    </Box>
                    {invoice.status === 'REFUNDED' && (
                        <Alert severity="info" sx={{ mt: 2 }}>This order was cancelled and the money was refunded.</Alert>
                    )}
                    <Table sx={{ mt: 2 }}>
                        <TableHead>
                            <TableRow>
                                <TableCell>Product</TableCell>
                                <TableCell align="right">Unit price</TableCell>
                                <TableCell align="right">Quantity</TableCell>
                                <TableCell align="right">Amount</TableCell>
                            </TableRow>
                        </TableHead>
                        <TableBody>
                            {invoice.items.map((item) => (
                                <TableRow key={item.sku}>
                                    <TableCell>{item.title}</TableCell>
                                    <TableCell align="right">$ {item.unitPrice.toFixed(2)}</TableCell>
                                    <TableCell align="right">{item.quantity}</TableCell>
                                    <TableCell align="right">$ {item.lineTotal.toFixed(2)}</TableCell>
                                </TableRow>
                            ))}
                        </TableBody>
                    </Table>
                    <Typography variant="h6" sx={{ mt: 2, textAlign: 'right' }}>Total: $ {invoice.total.toFixed(2)}</Typography>
                    <Typography variant="body2" color="text.secondary">Order {invoice.orderId}</Typography>
                    <Box sx={{ mt: 2, '@media print': { display: 'none' } }}>
                        <Button variant="contained" onClick={() => window.print()} sx={{ mr: 1 }}>Print or save as PDF</Button>
                        <Button onClick={() => navigate('/orders')}>My orders</Button>
                    </Box>
                </Paper>
            )}
        </Box>
    );
};

export default Invoice;
