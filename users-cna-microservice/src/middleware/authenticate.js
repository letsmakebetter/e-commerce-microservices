const { ApiError } = require('../errors')
const { readAccessToken } = require('../security')

/** Loads the user of the bearer token. The token is checked here too, not only in the gateway. */
const authenticate = (config, users) => async (req, res, next) => {
    try {
        const header = req.header('authorization') ?? ''
        const id = header.startsWith('Bearer ') ? readAccessToken(header.slice('Bearer '.length), config) : undefined
        const user = id && (await users.findById(id))
        if (!user) {
            res.setHeader('WWW-Authenticate', 'Bearer')
            throw new ApiError(401, 'UNAUTHENTICATED', 'Authentication is required.')
        }
        res.locals.user = user
        next()
    } catch (err) {
        next(err)
    }
}

module.exports = { authenticate }
