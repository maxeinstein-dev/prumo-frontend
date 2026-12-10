// The real AuthContext pulls in Firebase. The simulation only needs who is signed in: `globalThis.__currentUser`
// (undefined by default, which is what the real default context gave the scenarios before this stub).
// A scenario may put more of the context (login, signup, authMode...) in `globalThis.__auth`.
export const useAuth = () => ({ currentUser: (globalThis as any).__currentUser, ...((globalThis as any).__auth ?? {}) });
