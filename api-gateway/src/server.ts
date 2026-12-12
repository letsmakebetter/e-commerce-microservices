import { createApp } from './app'
import { loadConfig } from './config'

const config = loadConfig()

createApp(config).listen(config.port, () => {
    console.log(`API Gateway listening on port ${config.port}`)
    console.log(`  users    -> ${config.services.users}`)
    console.log(`  products -> ${config.services.products}`)
    console.log(`  cart     -> ${config.services.cart}`)
})
