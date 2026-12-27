const { log } = require('./log')
const { hashPassword } = require('./security')

/**
 * Creates the administrator of ADMIN_EMAIL / ADMIN_PASSWORD. Nobody can register as
 * an administrator, and an account that already has this e-mail is not changed.
 */
const ensureAdmin = async (config, users) => {
    const email = config.adminEmail.trim().toLowerCase()
    if (!email || !config.adminPassword) {
        return
    }
    const existing = await users.findByEmail(email)
    if (existing) {
        if (existing.role !== 'admin') {
            log('warn', 'ADMIN_EMAIL belongs to a customer account, no administrator was created')
        }
        return
    }
    await users.create({
        name: 'Administrator',
        email,
        mobile: '',
        preferences: {},
        passwordHash: await hashPassword(config.adminPassword),
        role: 'admin',
    })
    log('info', 'administrator account created')
}

module.exports = { ensureAdmin }
