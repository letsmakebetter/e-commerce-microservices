import { useEffect, useState } from 'react';
import { Navigate } from 'react-router-dom';
import Alert from '@mui/material/Alert';
import Box from '@mui/material/Box';
import Paper from '@mui/material/Paper';
import Typography from '@mui/material/Typography';
import { errorMessage } from '../../api/errors';
import { getNotifications, markNotificationsRead } from '../../api/notifications';
import useSession from '../../components/layout/useSession';
import { Notification } from '../../types/user';

const Notifications = () => {
    const session = useSession();
    const [notifications, setNotifications] = useState<Notification[] | undefined>();
    const [error, setError] = useState<string | null>(null);
    const userId = session?.user.id;

    useEffect(() => {
        if (userId === undefined) {
            return;
        }
        getNotifications()
            .then((loaded) => {
                setNotifications(loaded);
                if (loaded.some(({ read }) => !read)) {
                    markNotificationsRead().catch((err) => console.error('Could not mark notifications as read', err));
                }
            })
            .catch((err) => setError(errorMessage(err, 'Could not load your notifications.')));
    }, [userId]);

    if (!session) {
        return <Navigate to="/login?next=/notifications" replace />;
    }

    return (
        <Box sx={{ p: 1 }}>
            <Typography variant="h6" component="h1" sx={{ p: 1, color: 'text.primary' }}>Notifications</Typography>
            {error && <Alert severity="error" sx={{ m: 1 }}>{error}</Alert>}
            {!notifications && !error && <Typography sx={{ p: 1, color: 'text.primary' }}>Loading notifications...</Typography>}
            {notifications?.length === 0 && <Typography sx={{ p: 1 }} color="text.secondary">You have no notifications yet.</Typography>}
            {notifications?.map((notification) => (
                <Paper key={notification.id} elevation={3} sx={{ p: 2, mb: 1 }}>
                    <Typography sx={{ fontWeight: notification.read ? 'normal' : 'bold' }}>{notification.message}</Typography>
                    <Typography variant="body2" color="text.secondary">
                        {new Date(notification.createdAt).toLocaleString()} · Order {notification.orderId}
                    </Typography>
                </Paper>
            ))}
        </Box>
    );
};

export default Notifications;
