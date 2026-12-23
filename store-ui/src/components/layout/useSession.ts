import { useEffect, useState } from 'react'
import { getSession, Session, SESSION_CHANGED } from '../../api/session'

/** The signed-in user, updated when somebody signs in or out (also in another tab). */
const useSession = (): Session | undefined => {
    const [session, setSession] = useState(getSession)

    useEffect(() => {
        const refresh = () => setSession(getSession())
        window.addEventListener(SESSION_CHANGED, refresh)
        window.addEventListener('storage', refresh)
        return () => {
            window.removeEventListener(SESSION_CHANGED, refresh)
            window.removeEventListener('storage', refresh)
        }
    }, [])

    return session
}

export default useSession
