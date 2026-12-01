import { createBrowserLocalOwnerIdentityPort } from '../src/infrastructure/local-owner-identity'

for (const enabled of [undefined, '', 'false', 'TRUE', '1', 'true ']) {
  let rejected = false
  try {
    createBrowserLocalOwnerIdentityPort({ DEV: false, VITE_ENABLE_LOCAL_OWNER_IDENTITY: enabled })
  } catch (error) {
    rejected = error instanceof Error
      && error.message === 'local-owner-identity-disabled'
  }
  if (!rejected) throw new Error(`production-local-owner-identity-guard-not-enforced: ${String(enabled)}`)
}
console.log('Local owner identity production guard: passed')
