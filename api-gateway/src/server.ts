import { createApp } from './app'
import { loadConfig } from './config'
import { registerWithConsul } from './discovery/registration'
import { log } from './log'

const config = loadConfig()

const server = createApp(config).listen(config.port, () => {
    log('info', `API Gateway listening on port ${config.port}`, { services: config.services })
})
const deregister = registerWithConsul(config)

const shutdown = async () => {
    await deregister()
    server.close(() => process.exit(0))
    // Keep-alive connections must not hold the container open.
    setTimeout(() => process.exit(0), 3000).unref()
}
process.once('SIGTERM', shutdown)
process.once('SIGINT', shutdown)
