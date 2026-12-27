const { Router } = require('express')
const { authenticate } = require('../middleware/authenticate')
const { parse, profileUpdate } = require('../validation')
const { asyncRoute } = require('./asyncRoute')
const { publicProfile } = require('./publicProfile')

const usersRouter = (config, users, notifications) => {
    const router = Router()
    router.use(authenticate(config, users))

    router.get('/me', (_req, res) => {
        res.json(publicProfile(res.locals.user))
    })

    router.put(
        '/me',
        asyncRoute(async (req, res) => {
            const changes = parse(profileUpdate, req.body)
            res.json(publicProfile(await users.update(res.locals.user.id, changes)))
        }),
    )

    router.get(
        '/me/notifications',
        asyncRoute(async (_req, res) => {
            res.json({ data: await notifications.list(res.locals.user.id) })
        }),
    )

    router.post(
        '/me/notifications/read',
        asyncRoute(async (_req, res) => {
            await notifications.markAllRead(res.locals.user.id)
            res.status(204).end()
        }),
    )

    return router
}

module.exports = { usersRouter }
