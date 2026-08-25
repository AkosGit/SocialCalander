// @vitest-environment node
//
// Node, not the project-wide jsdom default: this file only reads source text off disk and runs
// regexes over it, so it needs no DOM. Set per-file rather than by editing vitest.config.ts,
// which this milestone is barred from touching (handoff §2).
import { describe, it, expect } from 'vitest'
import { readFileSync } from 'node:fs'
import { join } from 'node:path'
import { COLLECTIONS } from '@/src/data/schema'

// node:path + process.cwd(), never `new URL(x, import.meta.url)` — Vite statically rewrites that
// form as an asset reference, and with a dynamic argument it evaluates to the string "undefined".
const read = (...parts: string[]) => readFileSync(join(process.cwd(), ...parts), 'utf8')

/**
 * Comments are stripped from BOTH sources before anything is scanned. This is not hygiene, it is
 * the failure mode: `setup-appwrite.ts`'s comments are dense with literal attribute names
 * ("omitting it would fail: Unknown attribute: updatedAt", "see sectionTemplates.payload above"),
 * and `schema.ts`'s field comments name other fields. A scan that reads comment text pairs the
 * wrong things while still producing a plausible count — the same disease as the `actions.ts`
 * regex trap documented beside `app/(app)/queueRegistry.test.ts`.
 */
function stripComments(source: string): string {
  return source.replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '')
}

const SCHEMA = stripComments(read('src', 'data', 'schema.ts'))
const SETUP = stripComments(read('scripts', 'setup-appwrite.ts'))

/**
 * What an Appwrite attribute stores, at the only granularity both sources agree on. `number`
 * covers integer and float alike: `hue: number` and `lat: number | null` are the same TypeScript
 * type, so this oracle cannot tell which of the two creators is correct and does not pretend to.
 */
type Kind = 'string' | 'number' | 'boolean'

// ---------------------------------------------------------------------------------------------
// What the schema declares
// ---------------------------------------------------------------------------------------------

interface Field { name: string; type: string }

/** Every `export interface X { … }` in schema.ts, as name -> { extends, fields }. */
function interfaces(): Map<string, { base?: string; fields: Field[] }> {
  const out = new Map<string, { base?: string; fields: Field[] }>()
  // `[^{}]*` deliberately: it matches both the multi-line and the one-line declaration style
  // schema.ts uses, and an interface whose body nested a brace would fail to match AT ALL rather
  // than match up to the inner `}` and quietly report a short field list. That miss is caught
  // loudly by the "every document interface maps to a collection" assertion below.
  for (const m of SCHEMA.matchAll(/export interface (\w+)(?: extends (\w+))? \{([^{}]*)\}/g)) {
    const [, name, base, body] = m
    // Split on `;` as well as newlines: SettingsDoc declares several fields per line.
    const fields = body
      .split(/[;\n]/)
      .map((line) => /^\s*(\$?\w+)\??\s*:\s*(.+?)\s*$/.exec(line))
      .filter((m): m is RegExpExecArray => m !== null)
      .map(([, name, type]) => ({ name, type }))
    out.set(name, { base, fields })
  }
  return out
}

const INTERFACES = interfaces()

/** Fields of an interface plus, one level up, those of the interface it extends. */
function fieldsOf(name: string): Field[] {
  const found = INTERFACES.get(name)
  if (found === undefined) throw new Error(`schema.ts declares no interface ${name}`)
  const inherited = found.base === undefined ? [] : fieldsOf(found.base)
  return [...inherited, ...found.fields]
}

/** Which document interface each collection stores. Checked for exhaustiveness below. */
const DOC_INTERFACE: Record<string, string> = {
  people: 'PersonDoc',
  circles: 'CircleDoc',
  sections: 'SectionDoc',
  sectionTemplates: 'SectionTemplateDoc',
  events: 'EventDoc',
  interactions: 'InteractionDoc',
  tasks: 'TaskDoc',
  taskLists: 'TaskListDoc',
  gifts: 'GiftDoc',
  giftHistory: 'GiftHistoryDoc',
  captureNotes: 'CaptureNoteDoc',
  settings: 'SettingsDoc',
}

/**
 * Named types that resolve to a stored primitive. Every non-primitive field type must appear
 * here or in STORED_AS below, or the field's own assertion fails with "declare its kind" —
 * a new union type cannot silently arrive uncovered.
 */
const KIND_OF_ALIAS: Record<string, Kind> = {
  CadenceUnit: 'string',       // 'days' | 'weeks' | 'months'
  InteractionType: 'string',   // (typeof INTERACTION_TYPES)[number] — the six display labels
  CaptureNoteState: 'string',  // 'pending' | 'processed' | 'dismissed' | 'filed'
  CaptureNoteSource: 'string', // 'text' | 'voice'
}

/**
 * The declared exceptions to "one field, one attribute of the same name and the obvious kind".
 * Every entry is a deliberate design decision recorded elsewhere, not a waiver — an UNdeclared
 * mismatch fails. `[]` means the field is not stored as an attribute at all.
 */
const STORED_AS: Record<string, Record<string, Array<[string, Kind]>>> = {
  people: {
    // A nested `{ every, unit }` flattened into two scalar attributes.
    cadence: [['cadenceEvery', 'number'], ['cadenceUnit', 'string']],
    // M12 D-M12-3: Appwrite's SYSTEM `$createdAt`, mapped read-only by peopleRepo. The app never
    // writes it, so there is nothing to provision.
    createdAt: [],
  },
  // The repo is the JSON<->object boundary: the parsed array is stored as one string attribute.
  sections: { inputs: [['payload', 'string']] },
  // Same boundary, wider: a template persists as { title, payload } and everything else rides
  // inside the payload JSON.
  sectionTemplates: {
    description: [['payload', 'string']],
    sensitive: [['payload', 'string']],
    inputs: [['payload', 'string']],
  },
  // M10 D-M10-1: same JSON<->object boundary again, keeping its own name. Declared rather than
  // inferred because `AiProposal | null` is an object type stored as a string.
  captureNotes: { proposal: [['proposal', 'string']] },
}

/** The stored kind of a field's TypeScript type, or null if the type needs a declaration. */
function kindOfType(type: string): Kind | null {
  const bare = type
    .split('|')
    .map((part) => part.trim())
    .filter((part) => part !== 'null' && part !== 'undefined')
  if (bare.length !== 1) return null
  const [only] = bare
  if (only === 'string' || only === 'number' || only === 'boolean') return only
  return KIND_OF_ALIAS[only] ?? null
}

/** The attribute keys and kinds a collection's document type requires the setup script to create. */
function requiredAttributes(collection: string): Map<string, Kind> {
  const folded = STORED_AS[collection] ?? {}
  const out = new Map<string, Kind>()
  for (const field of fieldsOf(DOC_INTERFACE[collection])) {
    if (field.name.startsWith('$')) continue // Appwrite system fields: $id, $createdAt, …
    const declared = folded[field.name]
    if (declared !== undefined) {
      for (const [key, kind] of declared) out.set(key, kind)
      continue
    }
    const kind = kindOfType(field.type)
    if (kind === null) {
      throw new Error(
        `${DOC_INTERFACE[collection]}.${field.name} has type \`${field.type}\`, which is neither a ` +
        'stored primitive nor declared in KIND_OF_ALIAS / STORED_AS. Declare its kind.',
      )
    }
    out.set(field.name, kind)
  }
  return out
}

// ---------------------------------------------------------------------------------------------
// What the setup script provisions
// ---------------------------------------------------------------------------------------------

/** `createIntegerAttribute` -> 'number'. An unrecognised creator is an error, not a skip. */
function kindOfCreator(creator: string): Kind {
  if (creator === 'String') return 'string'
  if (creator === 'Integer' || creator === 'Float') return 'number'
  if (creator === 'Boolean') return 'boolean'
  throw new Error(`unrecognised Appwrite attribute creator create${creator}Attribute — teach this oracle its kind`)
}

/**
 * Every attribute `scripts/setup-appwrite.ts` creates, as collection -> key -> kind. Two shapes
 * exist: a literal key (`createBooleanAttribute(DB_ID, COLLECTIONS.gifts, 'sorted', false)`) and
 * the loop over a name array that provisions settings' booleans. Both are read; a loop read as
 * nothing would silently exempt eight settings fields from this oracle.
 */
function provisionedAttributes(): Map<string, Map<string, Kind>> {
  const out = new Map<string, Map<string, Kind>>()
  const add = (collection: string, key: string, kind: Kind) => {
    const set = out.get(collection) ?? new Map<string, Kind>()
    set.set(key, kind)
    out.set(collection, set)
  }

  for (const [, creator, collection, key] of SETUP.matchAll(
    /create(\w+)Attribute\(DB_ID, COLLECTIONS\.(\w+), '(\w+)'/g,
  )) {
    add(collection, key, kindOfCreator(creator))
  }

  // `for (const b of ['appLock', …]) { … createBooleanAttribute(DB_ID, COLLECTIONS.settings, b, …`
  for (const [, variable, list, body] of SETUP.matchAll(
    /for \(const (\w+) of \[([^\]]*)\]\) \{([\s\S]*?)\n {2}\}/g,
  )) {
    const names = [...list.matchAll(/'(\w+)'/g)].map((m) => m[1])
    const target = new RegExp(`create(\\w+)Attribute\\(DB_ID, COLLECTIONS\\.(\\w+), ${variable},`)
    const found = target.exec(body)
    if (found === null) continue
    const [, creator, collection] = found
    for (const name of names) add(collection, name, kindOfCreator(creator))
  }

  return out
}

const PROVISIONED = provisionedAttributes()

/**
 * `const peopleKeys = await attributeKeysOf(() => databases.getCollection(DB_ID, COLLECTIONS.people))`
 * — the keys-set variable each collection's existence check is read into. The names are not
 * mechanically derived from the collection id (`circleKeys`/`circles`, `sectionsKeys`/`sections`),
 * so the binding is read from the source rather than guessed from the name.
 */
function keySetBindings(): Map<string, string> {
  const out = new Map<string, string>()
  for (const [, variable, collection] of SETUP.matchAll(
    /const (\w+) = await attributeKeysOf\(\(\) => databases\.getCollection\(DB_ID, COLLECTIONS\.(\w+)\)\)/g,
  )) {
    out.set(variable, collection)
  }
  return out
}

const KEY_SETS = keySetBindings()

/**
 * Every literal `ensureAttribute` call, decomposed into the four things that must agree:
 * the keys set it skips against, the key it skips on, the attribute the callback actually
 * creates, and the log label.
 *
 * This exists because a mutation proved the earlier version of this oracle blind to it:
 * renaming ONLY `ensureAttribute`'s guard key left the created attribute correct, so the
 * schema/script comparison stayed green — while the script itself was now broken, because the
 * guard would never find the existing key and would re-create a provisioned attribute on every
 * run. That is the exact 400 `attribute_limit_exceeded` abort `ensureAttribute` was written to
 * prevent (see its doc comment in setup-appwrite.ts).
 */
function ensureAttributeCalls() {
  return [
    ...SETUP.matchAll(
      /ensureAttribute\((\w+), '(\w+)', \(\) => databases\.create\w+Attribute\(DB_ID, COLLECTIONS\.(\w+), '(\w+)'[^)]*\), '([\w.]+)'\)/g,
    ),
  ].map(([, keySet, guardKey, collection, createdKey, label]) => ({
    keySet, guardKey, collection, createdKey, label,
  }))
}

const CALLS = ensureAttributeCalls()

// ---------------------------------------------------------------------------------------------
// The oracle
// ---------------------------------------------------------------------------------------------

/**
 * THE DRIFT ORACLE for `scripts/setup-appwrite.ts`.
 *
 * Unlike `generate-sw.ts` / `generate-icons.ts`, this script had no drift oracle — so a milestone
 * could add a persisted field to `schema.ts`, write it from a repo, and ship with nothing in the
 * suite noticing that the attribute is never created.
 *
 * Be precise about what this does NOT cover. The standing live-deploy hazard (handoff §9 open
 * item 7) is that the script has never been RUN against the live instance, so an instance
 * provisioned before M11 lacks `people.snoozedUntil` even though the script creates it. No test
 * can see that; only running the script can. This oracle covers the other half — the script
 * against the schema — which is the half a test can prove.
 *
 * Enforced on file TEXT, not types (the R-Q-5 / R-PWA-4 limitation): a field introduced through a
 * type alias, a mapped type, or a second-level `extends` slips past. It is a guard against the
 * plausible mistake, not a proof.
 *
 * Still uncovered, deliberately: attribute SIZE (`snoozedUntil` at 16 vs `updatedAt` at 32 —
 * nothing in schema.ts declares a size to check against), REQUIREDNESS (many TypeScript-required
 * fields are provisioned optional on purpose, so the exception table would swamp the rule), and
 * INDEXES (`createIndex` has no schema-side declaration either).
 */
describe('setup-appwrite.ts provisions every field schema.ts persists', () => {
  // Guards the guard. Every assertion below iterates parsed output; a parse that silently
  // returned nothing would make the whole file vacuously green.
  it('parses both sources', () => {
    // Against the raw declaration count rather than a hard-coded number: this stays true as
    // schema.ts grows, and it goes red the moment one declaration stops matching — the
    // brace-nesting miss described beside the regex above.
    const declared = [...SCHEMA.matchAll(/^export interface /gm)].length
    expect(INTERFACES.size).toBe(declared)
    expect(declared).toBeGreaterThanOrEqual(16)
    expect(PROVISIONED.size).toBe(12)
    const total = [...PROVISIONED.values()].reduce((n, set) => n + set.size, 0)
    expect(total).toBe(80)
  })

  it('reads the settings boolean loop, not just the literal calls', () => {
    // The loop is the only provisioning site for these eight; a regex that missed it would
    // exempt them while still reporting a plausible settings count.
    expect([...(PROVISIONED.get('settings') ?? new Map()).keys()]).toContain('appLock')
    expect([...(PROVISIONED.get('settings') ?? new Map()).keys()]).toContain('digestThreads')
    expect(PROVISIONED.get('settings')?.size).toBe(11)
  })

  it('reads every ensureAttribute call', () => {
    // 73 calls in the script: 72 with a literal key, plus the one inside the settings boolean
    // loop, whose key is the loop variable and so cannot match the literal-call shape.
    expect([...SETUP.matchAll(/await ensureAttribute\(/g)]).toHaveLength(73)
    expect(CALLS).toHaveLength(72)
    expect(KEY_SETS.size).toBe(12)
    expect([...new Set(KEY_SETS.values())].sort()).toEqual(Object.keys(COLLECTIONS).sort())
  })

  it.each(CALLS.map((c) => [`${c.label} (${c.keySet})`, c] as const))(
    'ensureAttribute %s names one attribute consistently',
    (_label, call) => {
      // The keys set must be the one read from THIS call's collection — a copy-pasted keys set
      // from a neighbouring block skips against the wrong collection's attributes.
      expect(KEY_SETS.get(call.keySet)).toBe(call.collection)
      // The guard key must be the key the callback creates, or the guard never matches and the
      // attribute is re-created on every run.
      expect(call.guardKey).toBe(call.createdKey)
      // The log label is what a live run is read by; a wrong one misreports which attribute
      // was created or skipped.
      expect(call.label).toBe(`${call.collection}.${call.createdKey}`)
    },
  )

  it('the settings boolean loop is consistent too', () => {
    // Not covered by the literal-call assertions above: its key is the loop variable.
    const loop = /for \(const (\w+) of \[[^\]]*\]\) \{\s*await ensureAttribute\((\w+), \1, \(\) => databases\.create\w+Attribute\(DB_ID, COLLECTIONS\.(\w+), \1, [^)]*\), `(\w+)\.\$\{\1\}`\)/
      .exec(SETUP)
    expect(loop, 'the settings boolean loop no longer has the shape this oracle reads').not.toBeNull()
    const [, , keySet, collection, labelPrefix] = loop as RegExpExecArray
    expect(KEY_SETS.get(keySet)).toBe(collection)
    expect(labelPrefix).toBe(collection)
  })

  it('maps every collection to a document interface, and every document interface to a collection', () => {
    expect(Object.keys(DOC_INTERFACE).sort()).toEqual(Object.keys(COLLECTIONS).sort())
    const declaredDocs = [...INTERFACES.keys()].filter((n) => n.endsWith('Doc')).sort()
    expect(declaredDocs).toEqual(Object.values(DOC_INTERFACE).sort())
  })

  it.each(Object.keys(DOC_INTERFACE).sort())('%s', (collection) => {
    const required = requiredAttributes(collection)
    const provisioned = PROVISIONED.get(collection) ?? new Map<string, Kind>()

    const missing = [...required.keys()].filter((key) => !provisioned.has(key)).sort()
    expect(missing, `${DOC_INTERFACE[collection]} declares fields the setup script never creates`)
      .toEqual([])

    const phantom = [...provisioned.keys()].filter((key) => !required.has(key)).sort()
    expect(phantom, `the setup script creates attributes ${DOC_INTERFACE[collection]} has no field for`)
      .toEqual([])

    // Names alone are not enough: a `string` field provisioned as a boolean has the right key and
    // is still wrong. Size and requiredness remain uncovered — see the describe block's note.
    const wrongKind = [...required.entries()]
      .filter(([key, kind]) => provisioned.has(key) && provisioned.get(key) !== kind)
      .map(([key, kind]) => `${key}: schema says ${kind}, script creates ${provisioned.get(key)}`)
    expect(wrongKind, `${collection} attribute kinds disagree with ${DOC_INTERFACE[collection]}`)
      .toEqual([])
  })

  // The one field this oracle exists to have caught. Named explicitly so a future reader can see
  // the hazard the general assertion above now covers.
  it('provisions people.snoozedUntil (M11) and settings.appLock (M16)', () => {
    expect(PROVISIONED.get('people')?.get('snoozedUntil')).toBe('string')
    expect(PROVISIONED.get('settings')?.get('appLock')).toBe('boolean')
  })
})
