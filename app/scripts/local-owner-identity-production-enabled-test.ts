import {
  createBrowserLocalOwnerIdentityPort,
  LOCAL_OWNER_IDENTITY_STORAGE_KEY,
} from '../src/infrastructure/local-owner-identity'

const assert = (condition: boolean, message: string): void => {
  if (!condition) throw new Error(message)
}
const reasonOf = (operation: () => unknown): string | undefined => {
  try { operation() } catch (error) {
    return error instanceof Error ? error.message : undefined
  }
  return undefined
}

const values = new Map<string, string>()
const fakeStorage: Storage = {
  get length() { return values.size },
  clear: () => values.clear(),
  key: index => [...values.keys()][index] ?? null,
  getItem: key => values.get(key) ?? null,
  removeItem: key => { values.delete(key) },
  setItem: (key, value) => { values.set(key, value) },
}
let allocations = 0
Object.defineProperty(globalThis, 'window', {
  configurable: true,
  value: { localStorage: fakeStorage },
})
Object.defineProperty(globalThis, 'navigator', {
  configurable: true,
  value: { locks: { request: (_name: string, operation: () => unknown) => operation() } },
})
Object.defineProperty(globalThis, 'crypto', {
  configurable: true,
  value: { randomUUID: () => {
    allocations += 1
    return '123e4567-e89b-42d3-a456-426614174000'
  } },
})

const productionEnvironment = { DEV: false, VITE_ENABLE_LOCAL_OWNER_IDENTITY: 'true' } as const

async function main(): Promise<void> {
  const first = await createBrowserLocalOwnerIdentityPort(productionEnvironment).resolve()
  assert(first === 'owner:local:123e4567-e89b-42d3-a456-426614174000', 'enabled production identity format mismatch')
  assert(fakeStorage.getItem(LOCAL_OWNER_IDENTITY_STORAGE_KEY) === first, 'enabled production identity was not persisted')
  const restarted = await createBrowserLocalOwnerIdentityPort(productionEnvironment).resolve()
  assert(restarted === first && allocations === 1, 'enabled production identity did not survive restart')

  values.set(LOCAL_OWNER_IDENTITY_STORAGE_KEY, 'owner:local:corrupt')
  let corrupt: string | undefined
  try { await createBrowserLocalOwnerIdentityPort(productionEnvironment).resolve() } catch (error) {
    corrupt = error instanceof Error ? error.message : undefined
  }
  assert(corrupt === 'owner-identity-storage-corrupt', 'enabled production identity replaced corrupt ownership')
  assert(fakeStorage.getItem(LOCAL_OWNER_IDENTITY_STORAGE_KEY) === 'owner:local:corrupt', 'corrupt ownership was overwritten')

  for (const [target, capability] of [['window', 'storage'], ['navigator', 'lock'], ['crypto', 'crypto']] as const) {
    const descriptor = Object.getOwnPropertyDescriptor(globalThis, target)
    Reflect.deleteProperty(globalThis, target)
    assert(reasonOf(() => createBrowserLocalOwnerIdentityPort(productionEnvironment)) === `owner-identity-${capability}-unavailable`,
      `enabled production identity did not fail closed without ${target}`)
    Object.defineProperty(globalThis, target, descriptor!)
  }
  console.log('Local owner identity enabled production capabilities: passed')
}

void main().catch(error => { console.error(error); throw error })
