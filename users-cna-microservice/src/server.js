const { ensureAdmin } = require('./admin')
const { createApp } = require('./app')
const { loadConfig } = require('./config')
const { connectDatabase } = require('./db')
const { registerWithConsul } = require('./discovery/consul')
const { log } = require('./log')
const { startOrderNotifications } = require('./messaging/orderNotifications')
const { createNotificationRepository } = require('./repositories/notifications')
const { createUserRepository } = require('./repositories/users')

const start = async () => {
    const config = loadConfig()
    const { client, db } = await connectDatabase(config)
    await ensureAdmin(config, createUserRepository(db))

    const server = createApp(config, db).listen(config.port, () => log('info', `User Service listening on port ${config.port}`))
    const deregister = registerWithConsul(config)
    const stopNotifications = startOrderNotifications(config, createNotificationRepository(db))

    const shutdown = async () => {
        // Keep-alive connections must not hold the container open.
        setTimeout(() => process.exit(0), 5000).unref()
        await deregister()
        await stopNotifications()
        server.close(async () => {
            await client.close()
            process.exit(0)
        })
        server.closeIdleConnections()
    }
    process.once('SIGTERM', shutdown)
    process.once('SIGINT', shutdown)
}

start().catch((err) => {
    log('error', 'the service could not start', { error: err.stack ?? String(err) })
    process.exit(1)
})
