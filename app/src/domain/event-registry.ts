import type { JsonValue } from './event-ledger'

export type EventSchemaValidator = (payload: JsonValue) => boolean

export interface EventSchemaDefinition<Kind extends string = string> {
  readonly kind: Kind
  readonly schemaVersion: number
  readonly validate: EventSchemaValidator
}

export interface RegisteredEventSchema<Kind extends string = string> extends EventSchemaDefinition<Kind> {
  readonly registryId: string
  readonly registryVersion: string
}

export interface EventRegistry<Kind extends string = string> {
  readonly registryId: string
  readonly registryVersion: string
  readonly frozen: boolean
  readonly schemas: readonly RegisteredEventSchema<Kind>[]
  /**
   * 只读历史目录：仅用于按事件自带的 registryVersion 校验旧 envelope。
   * 当前目录仍只接受当前版本写入；历史目录不参与新事件登记。
   */
  readonly historical?: readonly EventRegistry<Kind>[]
}

export interface EventSchemaRef<Kind extends string = string> {
  readonly registryId: string
  readonly registryVersion: string
  readonly kind: Kind
  readonly schemaVersion: number
}

export type RegisterEventSchemaResult<Kind extends string = string> =
  | { readonly status: 'registered'; readonly registry: EventRegistry<Kind>; readonly schema: RegisteredEventSchema<Kind> }
  | { readonly status: 'duplicate-kind'; readonly registry: EventRegistry<Kind> }
  | { readonly status: 'registry-frozen'; readonly registry: EventRegistry<Kind> }
  | { readonly status: 'invalid-definition'; readonly registry: EventRegistry<Kind> }

export type FreezeEventRegistryResult<Kind extends string = string> =
  | { readonly status: 'frozen'; readonly registry: EventRegistry<Kind> }
  | { readonly status: 'already-frozen'; readonly registry: EventRegistry<Kind> }
  | { readonly status: 'invalid-registry'; readonly registry: EventRegistry<Kind> }

export type EventSchemaValidationResult<Kind extends string = string> =
  | { readonly status: 'valid'; readonly schemaRef: EventSchemaRef<Kind> }
  | { readonly status: 'invalid-registry' }
  | { readonly status: 'registry-not-frozen' }
  | { readonly status: 'schema-not-found' }
  | { readonly status: 'payload-invalid'; readonly schemaRef: EventSchemaRef<Kind> }
  | { readonly status: 'validator-threw'; readonly schemaRef: EventSchemaRef<Kind> }

/**
 * A registry is a versioned schema catalogue. It is mutable only by replacing
 * the immutable registry value before freeze; a frozen registry is a read-only
 * validation authority. New definitions require a new registry version.
 */
export function createEventRegistry<Kind extends string = string>(
  registryId: string,
  registryVersion: string,
): EventRegistry<Kind> {
  if (!registryId.trim() || !registryVersion.trim()) throw new Error('event-registry-identity-empty')
  return Object.freeze({
    registryId,
    registryVersion,
    frozen: false,
    schemas: Object.freeze([]) as readonly RegisteredEventSchema<Kind>[],
    historical: Object.freeze([]) as readonly EventRegistry<Kind>[],
  })
}

function isValidRegistry<Kind extends string>(registry: EventRegistry<Kind>): boolean {
  if (registry === null || typeof registry !== 'object' || !Object.isFrozen(registry)) return false
  if (typeof registry.registryId !== 'string' || !registry.registryId.trim()
    || typeof registry.registryVersion !== 'string' || !registry.registryVersion.trim()
    || typeof registry.frozen !== 'boolean'
    || !Array.isArray(registry.schemas) || !Object.isFrozen(registry.schemas)) return false
  const kinds = new Set<string>()
  const versions = new Set<string>([registry.registryVersion])
  for (const historical of registry.historical ?? []) {
    if (historical === null || typeof historical !== 'object' || historical.frozen !== true
      || !Object.isFrozen(historical) || historical.registryId !== registry.registryId
      || historical.registryVersion === registry.registryVersion
      || versions.has(historical.registryVersion)
      || !Array.isArray(historical.schemas)) return false
    versions.add(historical.registryVersion)
    for (const schema of historical.schemas) {
      if (schema === null || typeof schema !== 'object' || !Object.isFrozen(schema)
        || schema.registryId !== registry.registryId
        || schema.registryVersion !== historical.registryVersion
        || typeof schema.kind !== 'string' || !schema.kind.trim()
        || !Number.isInteger(schema.schemaVersion) || schema.schemaVersion < 1
        || typeof schema.validate !== 'function') return false
    }
  }
  for (const schema of registry.schemas) {
    if (schema === null || typeof schema !== 'object' || !Object.isFrozen(schema)
      || typeof schema.kind !== 'string' || !schema.kind.trim()
      || !Number.isInteger(schema.schemaVersion) || schema.schemaVersion < 1
      || schema.registryId !== registry.registryId
      || schema.registryVersion !== registry.registryVersion
      || typeof schema.validate !== 'function'
      || kinds.has(schema.kind)) return false
    kinds.add(schema.kind)
  }
  return true
}

export function registerEventSchema<Kind extends string>(
  registry: EventRegistry<Kind>,
  definition: EventSchemaDefinition<Kind>,
): RegisterEventSchemaResult<Kind> {
  if (!isValidRegistry(registry)) return { status: 'invalid-definition', registry }
  if (registry.frozen) return { status: 'registry-frozen', registry }
  if (definition === null || typeof definition !== 'object'
    || typeof definition.kind !== 'string'
    || !definition.kind.trim()
    || !Number.isInteger(definition.schemaVersion)
    || definition.schemaVersion < 1
    || typeof definition.validate !== 'function') {
    return { status: 'invalid-definition', registry }
  }
  if (registry.schemas.some(schema => schema.kind === definition.kind)) {
    return { status: 'duplicate-kind', registry }
  }
  const schema: RegisteredEventSchema<Kind> = Object.freeze({
    registryId: registry.registryId,
    registryVersion: registry.registryVersion,
    kind: definition.kind,
    schemaVersion: definition.schemaVersion,
    validate: definition.validate,
  })
  const next: EventRegistry<Kind> = Object.freeze({
    registryId: registry.registryId,
    registryVersion: registry.registryVersion,
    frozen: false,
    schemas: Object.freeze([...registry.schemas, schema]),
    historical: registry.historical,
  })
  return { status: 'registered', registry: next, schema }
}

/**
 * 把已冻结的历史目录挂到后继目录上，仅供旧事件回放校验。
 * 不复制、不改写历史 schema；当前目录的写入版本保持不变。
 */
export function withHistoricalEventRegistries<Kind extends string>(
  registry: EventRegistry<Kind>,
  historical: readonly EventRegistry<Kind>[],
): EventRegistry<Kind> {
  if (!isValidRegistry(registry) || registry.frozen) throw new Error('event-registry-historical-invalid-current')
  const known = new Set<string>([registry.registryVersion, ...(registry.historical ?? []).map(item => item.registryVersion)])
  for (const item of historical) {
    if (!isValidRegistry(item) || item.frozen !== true || item.registryId !== registry.registryId) {
      throw new Error('event-registry-historical-invalid-entry')
    }
    if (item.registryVersion === registry.registryVersion || known.has(item.registryVersion)) {
      throw new Error(`event-registry-historical-duplicate:${item.registryVersion}`)
    }
    known.add(item.registryVersion)
  }
  return Object.freeze({
    ...registry,
    historical: Object.freeze([...(registry.historical ?? []), ...historical]),
  })
}

export function freezeEventRegistry<Kind extends string>(
  registry: EventRegistry<Kind>,
): FreezeEventRegistryResult<Kind> {
  if (!isValidRegistry(registry)) return { status: 'invalid-registry', registry }
  if (registry.frozen) return { status: 'already-frozen', registry }
  return {
    status: 'frozen',
    registry: Object.freeze({
      registryId: registry.registryId,
      registryVersion: registry.registryVersion,
      frozen: true,
      schemas: Object.freeze([...registry.schemas]),
      historical: Object.freeze([...(registry.historical ?? [])]),
    }),
  }
}

export function validateEventPayload<Kind extends string>(
  registry: EventRegistry<Kind>,
  kind: Kind,
  payload: JsonValue,
  registryVersion?: string,
): EventSchemaValidationResult<Kind> {
  if (!isValidRegistry(registry)) return { status: 'invalid-registry' }
  if (!registry.frozen) return { status: 'registry-not-frozen' }
  const target = registryVersion === undefined || registryVersion === registry.registryVersion
    ? registry
    : registry.historical?.find(item => item.registryVersion === registryVersion)
  if (!target) return { status: 'schema-not-found' }
  const schema = target.schemas.find(item => item.kind === kind)
  if (!schema) return { status: 'schema-not-found' }
  const schemaRef: EventSchemaRef<Kind> = Object.freeze({
    registryId: schema.registryId,
    registryVersion: schema.registryVersion,
    kind: schema.kind,
    schemaVersion: schema.schemaVersion,
  })
  try {
    return schema.validate(payload)
      ? { status: 'valid', schemaRef }
      : { status: 'payload-invalid', schemaRef }
  } catch {
    return { status: 'validator-threw', schemaRef }
  }
}
