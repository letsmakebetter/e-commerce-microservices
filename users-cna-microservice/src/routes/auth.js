const { Router } = require('express')
const { ApiError } = require('../errors')
const { createAccessToken, hashPassword, verifyPassword } = require('../security')
const { credentials, parse, registration } = require('../validation')
const { asyncRoute } = require('./asyncRoute')
const { publicProfile } = require('./publicProfile')

// Compared when the e-mail is unknown, so the answer takes as long as for a wrong password.
const UNKNOWN_USER_HASH = hashPassword('no user has this password')

const authRouter = (config, users) => {
    const router = Router()

    router.post(
        '/register',
        asyncRoute(async (req, res) => {
            const { password, ...profile } = parse(registration, req.body)
            const user = await users.create({ ...profile, passwordHash: await hashPassword(password) })
            res.status(201).json(publicProfile(user))
        }),
    )

    router.post(
        '/login',
        asyncRoute(async (req, res) => {
            const { email, password } = parse(credentials, req.body)
            const user = await users.findByEmail(email)
            const correct = await verifyPassword(password, user?.passwordHash ?? (await UNKNOWN_USER_HASH))
            if (!user || !correct) {
                throw new ApiError(401, 'UNAUTHENTICATED', 'Incorrect email or password.')
            }
            res.json({ access_token: createAccessToken(user, config), token_type: 'bearer' })
        }),
    )

    return router
}

module.exports = { authRouter }
