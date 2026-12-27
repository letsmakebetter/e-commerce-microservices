import axiosClient, { apiUrl, useMocks } from './config'
import { Notification } from '../types/user'

const notificationsUrl = apiUrl + 'api/v1/users/me/notifications'

/** Fired on window after the notifications were marked as read. */
export const NOTIFICATIONS_READ = 'store-notifications-read'

/** Newest first. The User Service makes them from the order events. */
export const getNotifications = async (): Promise<Notification[]> => {
    if (useMocks) {
        return []
    }
    const response = await axiosClient.get(notificationsUrl)
    return response.data?.data ?? []
}

export const markNotificationsRead = async () => {
    if (!useMocks) {
        await axiosClient.post(notificationsUrl + '/read')
    }
    window.dispatchEvent(new Event(NOTIFICATIONS_READ))
}
