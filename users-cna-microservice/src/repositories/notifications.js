const DUPLICATE_KEY = 11000
const LIMIT = 50

const createNotificationRepository = (db) => {
    const notifications = db.collection('notifications')
    return {
        /** The event id is the key: an event that arrives twice gives one notification. */
        add: async ({ eventId, userId, type, orderId, message, createdAt }) => {
            try {
                await notifications.insertOne({ _id: eventId, userId, type, orderId, message, createdAt, read: false })
                return true
            } catch (err) {
                if (err.code === DUPLICATE_KEY) {
                    return false
                }
                throw err
            }
        },

        /** Newest first. */
        list: async (userId) => {
            const rows = await notifications.find({ userId }).sort({ createdAt: -1 }).limit(LIMIT).toArray()
            return rows.map(({ _id, userId: _owner, ...fields }) => ({ id: _id, ...fields }))
        },

        markAllRead: (userId) => notifications.updateMany({ userId, read: false }, { $set: { read: true } }),
    }
}

module.exports = { createNotificationRepository }
