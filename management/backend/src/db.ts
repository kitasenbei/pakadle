import { DatabaseSync } from 'node:sqlite'
import { DEFAULT_POLICIES } from './defaultPolicies'

export type Db = DatabaseSync
export type SqlValue = string | number | null
export type Row = Record<string, unknown>

export const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ', 'now')"

const BASELINE = `
CREATE TABLE users (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  token_hash TEXT NOT NULL UNIQUE,
  is_root INTEGER NOT NULL DEFAULT 0,
  invited_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);

CREATE TABLE policies (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL UNIQUE,
  system_key TEXT,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);

CREATE TABLE policy_permissions (
  policy_id INTEGER NOT NULL REFERENCES policies (id) ON DELETE CASCADE,
  permission TEXT NOT NULL,
  PRIMARY KEY (policy_id, permission)
);

CREATE TABLE events (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  owner_id INTEGER NOT NULL REFERENCES users (id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  description TEXT,
  background BLOB,
  background_type TEXT,
  background_updated_at TEXT,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX ix_events_owner_id ON events (owner_id);

CREATE TABLE grants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
  policy_id INTEGER NOT NULL REFERENCES policies (id) ON DELETE RESTRICT,
  scope TEXT NOT NULL,
  event_id INTEGER REFERENCES events (id) ON DELETE CASCADE,
  granted_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX ix_grants_user_id ON grants (user_id);

CREATE TABLE participants (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  is_registered INTEGER NOT NULL DEFAULT 1,
  stays_playing INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX ix_participants_event_id ON participants (event_id);

CREATE TABLE stages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  event_id INTEGER NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  position INTEGER NOT NULL,
  format TEXT,
  is_completed INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  UNIQUE (event_id, position)
);

CREATE TABLE matches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stage_id INTEGER NOT NULL REFERENCES stages (id) ON DELETE CASCADE,
  round_name TEXT,
  match_status TEXT NOT NULL DEFAULT 'scheduled',
  is_completed INTEGER NOT NULL DEFAULT 0,
  is_bye INTEGER NOT NULL DEFAULT 0,
  scheduled_time TEXT,
  match_link TEXT,
  referee_name TEXT,
  forfeit_reason TEXT,
  rematch_of_match_id INTEGER REFERENCES matches (id) ON DELETE CASCADE,
  rematch_if_winner_of_match_id INTEGER REFERENCES matches (id) ON DELETE SET NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_at TEXT NOT NULL DEFAULT (${NOW})
);
CREATE INDEX ix_matches_stage_id ON matches (stage_id);
CREATE INDEX ix_matches_rematch_of ON matches (rematch_of_match_id);

CREATE TABLE match_slots (
  match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  slot INTEGER NOT NULL,
  participant_id INTEGER REFERENCES participants (id) ON DELETE SET NULL,
  score REAL,
  placing INTEGER,
  forfeited INTEGER NOT NULL DEFAULT 0,
  PRIMARY KEY (match_id, slot)
);
CREATE INDEX ix_match_slots_participant_id ON match_slots (participant_id);

CREATE TABLE advancements (
  source_match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  placing INTEGER NOT NULL,
  target_match_id INTEGER NOT NULL REFERENCES matches (id) ON DELETE CASCADE,
  PRIMARY KEY (source_match_id, placing)
);
CREATE INDEX ix_advancements_target ON advancements (target_match_id);
`

function baseline(db: Db): void {
  db.exec(BASELINE)
  const insertPolicy = db.prepare('INSERT INTO policies (name, system_key) VALUES (?, ?)')
  const insertPermission = db.prepare('INSERT INTO policy_permissions (policy_id, permission) VALUES (?, ?)')
  for (const policy of DEFAULT_POLICIES) {
    const id = Number(insertPolicy.run(policy.name, policy.system_key).lastInsertRowid)
    for (const permission of policy.permissions) {
      insertPermission.run(id, permission)
    }
  }
}

function addEventColor(db: Db): void {
  db.exec('ALTER TABLE events ADD COLUMN color TEXT')
}

// A name now identifies one person. Any duplicates from before get a number ("Dog 2"),
// oldest account keeping the plain name, before the index makes it a rule.
function uniqueUserNames(db: Db): void {
  const taken = new Set<string>()
  const rename = db.prepare('UPDATE users SET name = ? WHERE id = ?')
  for (const row of db.prepare('SELECT id, name FROM users ORDER BY id').all()) {
    const base = String(row.name).trim()
    let name = base
    for (let suffix = 2; taken.has(name.toLowerCase()); suffix++) {
      name = `${base} ${suffix}`
    }
    taken.add(name.toLowerCase())
    if (name !== row.name) {
      rename.run(name, Number(row.id))
    }
  }
  db.exec('CREATE UNIQUE INDEX ux_users_name ON users (name COLLATE NOCASE)')
}

// Sign-in moves from per-account tokens to a handle and password with server-side sessions.
// Accounts get a password through a one-time setup link. The old tokens stop working: only the
// main account keeps one, its ADMIN_TOKEN recovery key, which is rewritten at every start.
function passwordsAndSessions(db: Db): void {
  db.exec(`
    ALTER TABLE users ADD COLUMN password_hash TEXT;
    ALTER TABLE users ADD COLUMN setup_hash TEXT;
    ALTER TABLE users ADD COLUMN setup_expires_at TEXT;
    CREATE UNIQUE INDEX ux_users_setup_hash ON users (setup_hash);
    UPDATE users SET token_hash = 'retired-' || id || '-' || lower(hex(randomblob(16))) WHERE is_root = 0;

    CREATE TABLE sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      user_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      token_hash TEXT NOT NULL UNIQUE,
      created_at TEXT NOT NULL DEFAULT (${NOW}),
      expires_at TEXT NOT NULL
    );
    CREATE INDEX ix_sessions_user_id ON sessions (user_id);
  `)
}

// Deleting an event or an account moves it to a trash only the main account sees, restores or
// empties. Also adds any built-in policy the database does not have yet (Pakadle Moderation).
function trashAndModeration(db: Db): void {
  db.exec(`
    ALTER TABLE events ADD COLUMN deleted_at TEXT;
    ALTER TABLE events ADD COLUMN deleted_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
    ALTER TABLE users ADD COLUMN deleted_at TEXT;
    ALTER TABLE users ADD COLUMN deleted_by INTEGER REFERENCES users (id) ON DELETE SET NULL;
  `)
  addMissingDefaultPolicies(db)
}

// Adds any built-in policy the database does not have yet, by name.
function addMissingDefaultPolicies(db: Db): void {
  const exists = db.prepare('SELECT 1 FROM policies WHERE name = ? COLLATE NOCASE')
  const insertPolicy = db.prepare('INSERT INTO policies (name, system_key) VALUES (?, ?)')
  const insertPermission = db.prepare('INSERT INTO policy_permissions (policy_id, permission) VALUES (?, ?)')
  for (const policy of DEFAULT_POLICIES) {
    if (exists.get(policy.name)) {
      continue
    }
    const id = Number(insertPolicy.run(policy.name, policy.system_key).lastInsertRowid)
    for (const permission of policy.permissions) {
      insertPermission.run(id, permission)
    }
  }
}

// An invite is a one-time link that becomes an account when used: the person picks their own
// handle and password. It can carry the access the account starts with.
function invites(db: Db): void {
  db.exec(`
    CREATE TABLE invites (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      code_hash TEXT NOT NULL UNIQUE,
      created_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
      policy_id INTEGER REFERENCES policies (id) ON DELETE CASCADE,
      scope TEXT,
      event_id INTEGER REFERENCES events (id) ON DELETE CASCADE,
      created_at TEXT NOT NULL DEFAULT (${NOW}),
      expires_at TEXT NOT NULL,
      used_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
      used_at TEXT
    );
  `)
}

// Players can register for an event with Discord through a public link. Only their Discord ID
// (to stop double sign-ups), display name and avatar are kept, as a participant; no account.
// An event can hide avatars, which load from Discord and so tell Discord who is looking.
function discordRegistration(db: Db): void {
  db.exec(`
    ALTER TABLE events ADD COLUMN registration_code TEXT;
    ALTER TABLE events ADD COLUMN registration_open INTEGER NOT NULL DEFAULT 0;
    ALTER TABLE events ADD COLUMN registration_limit INTEGER;
    ALTER TABLE events ADD COLUMN discord_avatars INTEGER NOT NULL DEFAULT 1;
    CREATE UNIQUE INDEX ux_events_registration_code ON events (registration_code);
    ALTER TABLE participants ADD COLUMN discord_id TEXT;
    ALTER TABLE participants ADD COLUMN discord_avatar TEXT;
    CREATE UNIQUE INDEX ux_participants_discord ON participants (event_id, discord_id);
  `)
}

// A Discord-registered player can say when they're free through a personal link, after proving
// with Discord that they are that player. Times are real dates: half-hours counted from the Unix
// epoch (UTC), so a mark means one specific day and time.
function availability(db: Db): void {
  db.exec(`
    ALTER TABLE participants ADD COLUMN availability_code TEXT;
    ALTER TABLE participants ADD COLUMN availability TEXT;
    ALTER TABLE participants ADD COLUMN availability_time_zone TEXT;
    ALTER TABLE participants ADD COLUMN availability_updated_at TEXT;
    ALTER TABLE participants ADD COLUMN availability_session_hash TEXT;
    ALTER TABLE participants ADD COLUMN availability_session_expires_at TEXT;
    CREATE UNIQUE INDEX ux_participants_availability_code ON participants (availability_code);
  `)
}

// The point of an event's image that stays in view wherever it is cropped (banner, cards, the
// registration page), as percentages across and down. The centre until someone picks another.
function imageFocus(db: Db): void {
  db.exec(`
    ALTER TABLE events ADD COLUMN image_focus_x REAL NOT NULL DEFAULT 50;
    ALTER TABLE events ADD COLUMN image_focus_y REAL NOT NULL DEFAULT 50;
  `)
}

// Players sign in with Discord to look at the events they're in. They get no account: just a
// short session tied to their Discord ID, which sees those events and nothing else.
function playerSessions(db: Db): void {
  db.exec(`
    CREATE TABLE player_sessions (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      token_hash TEXT NOT NULL UNIQUE,
      discord_id TEXT NOT NULL,
      name TEXT NOT NULL,
      created_at TEXT NOT NULL DEFAULT (${NOW}),
      expires_at TEXT NOT NULL
    );
  `)
}

// An organizer can ban a Discord account from all their events. It reaches only the events
// that organizer owns, never the rest of the site.
function organizerBans(db: Db): void {
  db.exec(`
    CREATE TABLE bans (
      id INTEGER PRIMARY KEY AUTOINCREMENT,
      owner_id INTEGER NOT NULL REFERENCES users (id) ON DELETE CASCADE,
      discord_id TEXT NOT NULL,
      name TEXT NOT NULL,
      banned_by INTEGER REFERENCES users (id) ON DELETE SET NULL,
      created_at TEXT NOT NULL DEFAULT (${NOW}),
      UNIQUE (owner_id, discord_id)
    );
  `)
}

// Ambassadors invite new organizers. The Owner policy gains the new permission, and the built-in
// Pakadle Ambassador policy is added.
function ambassadors(db: Db): void {
  db.prepare(
    `INSERT OR IGNORE INTO policy_permissions (policy_id, permission)
    SELECT id, 'organizers.invite' FROM policies WHERE system_key = 'owner'`,
  ).run()
  addMissingDefaultPolicies(db)
}

// A small copy of each event's image for the event list, which otherwise loads the full image.
function thumbnails(db: Db): void {
  db.exec(`
    ALTER TABLE events ADD COLUMN thumbnail BLOB;
    ALTER TABLE events ADD COLUMN thumbnail_type TEXT;
  `)
}

const MIGRATIONS: Array<(db: Db) => void> = [
  baseline,
  addEventColor,
  uniqueUserNames,
  passwordsAndSessions,
  trashAndModeration,
  invites,
  discordRegistration,
  availability,
  imageFocus,
  playerSessions,
  organizerBans,
  ambassadors,
  thumbnails,
]

export const SCHEMA_VERSION = MIGRATIONS.length

const openTransactions = new WeakSet<Db>()

export function transaction<T>(db: Db, fn: () => T): T {
  if (openTransactions.has(db)) {
    return fn()
  }
  openTransactions.add(db)
  db.exec('BEGIN')
  try {
    const result = fn()
    db.exec('COMMIT')
    return result
  } catch (error) {
    db.exec('ROLLBACK')
    throw error
  } finally {
    openTransactions.delete(db)
  }
}

export function schemaVersion(db: Db): number {
  return Number(db.prepare('PRAGMA user_version').get()?.user_version ?? 0)
}

export function openDatabase(path: string): Db {
  const db = new DatabaseSync(path)
  db.exec('PRAGMA foreign_keys = ON')
  const current = schemaVersion(db)
  if (current > MIGRATIONS.length) {
    throw new Error(`Database schema version ${current} is newer than this application supports`)
  }
  MIGRATIONS.slice(current).forEach((migrate, offset) => {
    transaction(db, () => {
      migrate(db)
      db.exec(`PRAGMA user_version = ${current + offset + 1}`)
    })
  })
  return db
}

export function toSql(value: string | number | boolean | null): SqlValue {
  return typeof value === 'boolean' ? (value ? 1 : 0) : value
}

export function updateRow(
  db: Db,
  table: 'events' | 'participants' | 'matches',
  id: number,
  fields: Record<string, string | number | boolean | null | undefined>,
): void {
  const entries = Object.entries(fields).filter(
    (entry): entry is [string, string | number | boolean | null] => entry[1] !== undefined,
  )
  if (entries.length === 0) {
    return
  }
  const assignments = entries.map(([column]) => `${column} = ?`)
  if (table === 'matches') {
    assignments.push(`updated_at = ${NOW}`)
  }
  db.prepare(`UPDATE ${table} SET ${assignments.join(', ')} WHERE id = ?`).run(
    ...entries.map(([, value]) => toSql(value)),
    id,
  )
}
