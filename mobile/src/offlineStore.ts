import * as Crypto from 'expo-crypto';
import * as FileSystem from 'expo-file-system/legacy';
import * as SecureStore from 'expo-secure-store';
import * as SQLite from 'expo-sqlite';

export const OFFLINE_WINDOW_MS = 7 * 24 * 60 * 60 * 1000;
export const MAX_LEARNING_FILE_BYTES = 10 * 1024 * 1024;

export type DraftKind = 'assignment' | 'discussion';
export type DraftStatus = 'draft' | 'pending' | 'syncing' | 'failed' | 'sent';

export type OfflineDraft = {
  id: string;
  accountId: string;
  kind: DraftKind;
  courseId: string;
  targetId: string;
  parentId: string | null;
  content: string;
  fileUri: string;
  fileName: string;
  fileType: string;
  dueAt: number | null;
  mutationId: string;
  status: DraftStatus;
  attempts: number;
  nextAttemptAt: number;
  lastError: string;
  serverId: string;
  createdAt: number;
  updatedAt: number;
};

export type OfflineFile = {
  resourceId: string;
  courseId: string;
  uri: string;
  fileName: string;
  contentType: string;
  expiresAt: number;
};

type CacheRow = {
  payload: string;
  expires_at: number;
};

type DraftRow = {
  id: string;
  account_id: string;
  kind: DraftKind;
  course_id: string;
  target_id: string;
  content: string;
  due_at: number | null;
  parent_id: string | null;
  file_uri: string;
  file_name: string;
  file_type: string;
  mutation_id: string;
  status: DraftStatus;
  attempts: number;
  next_attempt_at: number;
  last_error: string;
  server_id: string;
  created_at: number;
  updated_at: number;
};

type FileRow = {
  resource_id: string;
  course_id: string;
  uri: string;
  file_name: string;
  content_type: string;
  expires_at: number;
};

const databasePromises = new Map<string, Promise<SQLite.SQLiteDatabase>>();
const databaseKeyPrefix = 'lms_offline_db_key_';
const offlineDirectoryName = 'offline-learning/';

const assertAccountId = (accountId: string) => {
  if (!/^[0-9a-f]{24}$/i.test(accountId)) {
    throw new Error('The signed-in account ID is invalid for offline storage.');
  }
};

const getDatabase = async (accountId: string) => {
  assertAccountId(accountId);
  const existing = databasePromises.get(accountId);
  if (existing) return existing;

  const opening = (async () => {
    const keyName = `${databaseKeyPrefix}${accountId}`;
    let key = await SecureStore.getItemAsync(keyName);
    if (!key) {
      const bytes = await Crypto.getRandomBytesAsync(32);
      key = Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
      await SecureStore.setItemAsync(keyName, key);
    }

    const database = await SQLite.openDatabaseAsync(`lms-offline-${accountId}.db`);
    try {
      await database.execAsync(`PRAGMA key = "x'${key}'";`);
      const cipher = await database.getFirstAsync<{ cipher_version: string }>(
        'PRAGMA cipher_version;',
      );
      if (!cipher?.cipher_version) {
        throw new Error('Encrypted offline storage is unavailable. Install the LMSApp development build.');
      }
      await database.execAsync(`
        PRAGMA journal_mode = WAL;
        PRAGMA foreign_keys = ON;
        CREATE TABLE IF NOT EXISTS offline_cache (
          cache_key TEXT PRIMARY KEY NOT NULL,
          account_id TEXT NOT NULL,
          course_id TEXT,
          payload TEXT NOT NULL,
          cached_at INTEGER NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS offline_cache_course_idx
          ON offline_cache (course_id, expires_at);
        CREATE TABLE IF NOT EXISTS offline_files (
          resource_id TEXT PRIMARY KEY NOT NULL,
          account_id TEXT NOT NULL,
          course_id TEXT NOT NULL,
          uri TEXT NOT NULL,
          file_name TEXT NOT NULL,
          content_type TEXT NOT NULL,
          expires_at INTEGER NOT NULL
        );
        CREATE TABLE IF NOT EXISTS offline_drafts (
          id TEXT PRIMARY KEY NOT NULL,
          account_id TEXT NOT NULL,
          kind TEXT NOT NULL,
          course_id TEXT NOT NULL,
          target_id TEXT NOT NULL,
          parent_id TEXT,
          content TEXT NOT NULL,
          file_uri TEXT NOT NULL DEFAULT '',
          file_name TEXT NOT NULL DEFAULT '',
          file_type TEXT NOT NULL DEFAULT '',
          due_at INTEGER,
          mutation_id TEXT NOT NULL,
          status TEXT NOT NULL,
          attempts INTEGER NOT NULL DEFAULT 0,
          next_attempt_at INTEGER NOT NULL DEFAULT 0,
          last_error TEXT NOT NULL DEFAULT '',
          server_id TEXT NOT NULL DEFAULT '',
          created_at INTEGER NOT NULL,
          updated_at INTEGER NOT NULL
        );
        CREATE INDEX IF NOT EXISTS offline_drafts_queue_idx
          ON offline_drafts (status, next_attempt_at, created_at);
        PRAGMA user_version = 1;
      `);
      await recoverInFlightDrafts(database, accountId);
      return database;
    } catch (error) {
      await database.closeAsync();
      throw error;
    }
  })();

  databasePromises.set(accountId, opening);
  try {
    return await opening;
  } catch (error) {
    databasePromises.delete(accountId);
    throw error;
  }
};

const recoverInFlightDrafts = async (database: SQLite.SQLiteDatabase, accountId: string) => {
  await database.runAsync(
    `UPDATE offline_drafts SET status = 'pending', next_attempt_at = 0
     WHERE account_id = ? AND status = 'syncing'`,
    accountId,
  );
};

const mapDraft = (accountId: string, row: DraftRow): OfflineDraft => ({
  id: row.id,
  accountId,
  kind: row.kind,
  courseId: row.course_id,
  targetId: row.target_id,
  parentId: row.parent_id,
  content: row.content,
  fileUri: row.file_uri,
  fileName: row.file_name,
  fileType: row.file_type,
  dueAt: row.due_at,
  mutationId: row.mutation_id,
  status: row.status,
  attempts: row.attempts,
  nextAttemptAt: row.next_attempt_at,
  lastError: row.last_error,
  serverId: row.server_id,
  createdAt: row.created_at,
  updatedAt: row.updated_at,
});

const mapFile = (row: FileRow): OfflineFile => ({
  resourceId: row.resource_id,
  courseId: row.course_id,
  uri: row.uri,
  fileName: row.file_name,
  contentType: row.content_type,
  expiresAt: row.expires_at,
});

export const getOfflineExpiry = (
  now = Date.now(),
  accessExpiresAt?: string | number | Date | null,
) => {
  const accessTime = accessExpiresAt instanceof Date
    ? accessExpiresAt.getTime()
    : typeof accessExpiresAt === 'string'
      ? new Date(accessExpiresAt).getTime()
      : typeof accessExpiresAt === 'number'
        ? accessExpiresAt
        : Number.POSITIVE_INFINITY;
  if (!Number.isFinite(accessTime) && accessExpiresAt != null) {
    throw new Error('The course access expiry date is invalid.');
  }
  return Math.min(now + OFFLINE_WINDOW_MS, accessTime);
};

export const makeOfflineDirectory = async (accountId: string) => {
  assertAccountId(accountId);
  if (!FileSystem.documentDirectory) {
    throw new Error('The app document storage is unavailable.');
  }
  const directory = `${FileSystem.documentDirectory}${offlineDirectoryName}${accountId}/`;
  await FileSystem.makeDirectoryAsync(directory, { intermediates: true });
  return directory;
};

export const cacheOfflineValue = async <T,>(
  accountId: string,
  cacheKey: string,
  courseId: string | null,
  value: T,
  expiresAt: number,
) => {
  if (expiresAt <= Date.now()) return;
  const database = await getDatabase(accountId);
  await database.runAsync(
    `INSERT INTO offline_cache (cache_key, account_id, course_id, payload, cached_at, expires_at)
     VALUES (?, ?, ?, ?, ?, ?)
     ON CONFLICT(cache_key) DO UPDATE SET
       account_id = excluded.account_id,
       course_id = excluded.course_id,
       payload = excluded.payload,
       cached_at = excluded.cached_at,
       expires_at = excluded.expires_at`,
    cacheKey,
    accountId,
    courseId,
    JSON.stringify(value),
    Date.now(),
    expiresAt,
  );
};

export const readOfflineValue = async <T,>(accountId: string, cacheKey: string): Promise<T | null> => {
  const database = await getDatabase(accountId);
  const row = await database.getFirstAsync<CacheRow>(
    'SELECT payload, expires_at FROM offline_cache WHERE cache_key = ? AND account_id = ?',
    cacheKey,
    accountId,
  );
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await database.runAsync(
      'DELETE FROM offline_cache WHERE cache_key = ? AND account_id = ?',
      cacheKey,
      accountId,
    );
    return null;
  }
  return JSON.parse(row.payload) as T;
};

export const saveOfflineFile = async (accountId: string, file: OfflineFile) => {
  const database = await getDatabase(accountId);
  await database.runAsync(
    `INSERT INTO offline_files
     (resource_id, account_id, course_id, uri, file_name, content_type, expires_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)
     ON CONFLICT(resource_id) DO UPDATE SET
       account_id = excluded.account_id,
       course_id = excluded.course_id,
       uri = excluded.uri,
       file_name = excluded.file_name,
       content_type = excluded.content_type,
       expires_at = excluded.expires_at`,
    file.resourceId,
    accountId,
    file.courseId,
    file.uri,
    file.fileName,
    file.contentType,
    file.expiresAt,
  );
};

export const readOfflineFile = async (accountId: string, resourceId: string) => {
  const database = await getDatabase(accountId);
  const row = await database.getFirstAsync<FileRow>(
    `SELECT resource_id, course_id, uri, file_name, content_type, expires_at
     FROM offline_files WHERE resource_id = ? AND account_id = ?`,
    resourceId,
    accountId,
  );
  if (!row) return null;
  if (row.expires_at <= Date.now()) {
    await FileSystem.deleteAsync(row.uri, { idempotent: true });
    await database.runAsync(
      'DELETE FROM offline_files WHERE resource_id = ? AND account_id = ?',
      resourceId,
      accountId,
    );
    return null;
  }
  const info = await FileSystem.getInfoAsync(row.uri);
  if (!info.exists) {
    await database.runAsync(
      'DELETE FROM offline_files WHERE resource_id = ? AND account_id = ?',
      resourceId,
      accountId,
    );
    return null;
  }
  return mapFile(row);
};

export const saveOfflineDraft = async (
  accountId: string,
  draft: Omit<OfflineDraft, 'accountId' | 'createdAt' | 'updatedAt' | 'attempts' | 'nextAttemptAt' | 'lastError' | 'serverId' | 'mutationId' | 'status'>,
) => {
  const database = await getDatabase(accountId);
  const now = Date.now();
  const result = await database.runAsync(
    `INSERT INTO offline_drafts
     (id, account_id, kind, course_id, target_id, parent_id, content, file_uri, file_name,
      file_type, due_at, mutation_id, status, attempts, next_attempt_at, last_error,
      server_id, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, '', 'draft', 0, 0, '', '', ?, ?)
     ON CONFLICT(id) DO UPDATE SET
       content = excluded.content,
       parent_id = excluded.parent_id,
       file_uri = excluded.file_uri,
       file_name = excluded.file_name,
       file_type = excluded.file_type,
       due_at = excluded.due_at,
       status = 'draft',
       mutation_id = '',
       attempts = 0,
       next_attempt_at = 0,
       last_error = '',
       server_id = '',
       updated_at = excluded.updated_at
     WHERE offline_drafts.status IN ('draft', 'failed', 'sent')`,
    draft.id,
    accountId,
    draft.kind,
    draft.courseId,
    draft.targetId,
    draft.parentId,
    draft.content,
    draft.fileUri,
    draft.fileName,
    draft.fileType,
    draft.dueAt,
    now,
    now,
  );
  if (result.changes === 0) {
    throw new Error('This queued item is being synchronized and can no longer be edited.');
  }
};

export const getOfflineDrafts = async (accountId: string, courseId?: string) => {
  const database = await getDatabase(accountId);
  const rows = courseId
    ? await database.getAllAsync<DraftRow>(
      'SELECT * FROM offline_drafts WHERE account_id = ? AND course_id = ? ORDER BY created_at DESC',
      accountId,
      courseId,
    )
    : await database.getAllAsync<DraftRow>(
      'SELECT * FROM offline_drafts WHERE account_id = ? ORDER BY created_at DESC',
      accountId,
    );
  return rows.map((row) => mapDraft(accountId, row));
};

export const getOfflineDraft = async (accountId: string, draftId: string) => {
  const database = await getDatabase(accountId);
  const row = await database.getFirstAsync<DraftRow>(
    'SELECT * FROM offline_drafts WHERE id = ? AND account_id = ?',
    draftId,
    accountId,
  );
  return row ? mapDraft(accountId, row) : null;
};

export const queueOfflineDraft = async (accountId: string, draftId: string, mutationId: string) => {
  const database = await getDatabase(accountId);
  const result = await database.runAsync(
    `UPDATE offline_drafts SET status = 'pending', mutation_id = ?, attempts = 0,
     next_attempt_at = 0, last_error = '', updated_at = ?
     WHERE id = ? AND account_id = ? AND status IN ('draft', 'failed')`,
    mutationId,
    Date.now(),
    draftId,
    accountId,
  );
  if (result.changes !== 1) {
    throw new Error('This item is already queued or has been sent.');
  }
};

export const claimNextOfflineDraft = async (accountId: string) => {
  const database = await getDatabase(accountId);
  const now = Date.now();
  const candidate = await database.getFirstAsync<DraftRow>(
    `SELECT * FROM offline_drafts
     WHERE account_id = ? AND status = 'pending' AND next_attempt_at <= ?
     ORDER BY created_at ASC LIMIT 1`,
    accountId,
    now,
  );
  if (!candidate) return null;
  const result = await database.runAsync(
    `UPDATE offline_drafts SET status = 'syncing', attempts = attempts + 1, updated_at = ?
     WHERE id = ? AND account_id = ? AND status = 'pending' AND next_attempt_at <= ?`,
    now,
    candidate.id,
    accountId,
    now,
  );
  if (result.changes !== 1) return null;
  return mapDraft(accountId, { ...candidate, attempts: candidate.attempts + 1, updated_at: now });
};

export const retryOfflineDraft = async (accountId: string, draft: OfflineDraft, message: string) => {
  const database = await getDatabase(accountId);
  const delay = Math.min(5 * 60 * 1000, 2000 * (2 ** Math.min(draft.attempts - 1, 7)));
  await database.runAsync(
    `UPDATE offline_drafts SET status = 'pending', next_attempt_at = ?, last_error = ?,
     updated_at = ? WHERE id = ? AND account_id = ? AND status = 'syncing'`,
    Date.now() + delay,
    message,
    Date.now(),
    draft.id,
    accountId,
  );
};

export const failOfflineDraft = async (accountId: string, draftId: string, message: string) => {
  const database = await getDatabase(accountId);
  await database.runAsync(
    `UPDATE offline_drafts SET status = 'failed', last_error = ?, updated_at = ?
     WHERE id = ? AND account_id = ? AND status = 'syncing'`,
    message,
    Date.now(),
    draftId,
    accountId,
  );
};

export const completeOfflineDraft = async (
  accountId: string,
  draftId: string,
  serverId: string,
) => {
  const database = await getDatabase(accountId);
  await database.runAsync(
    `UPDATE offline_drafts SET status = 'sent', server_id = ?, last_error = '',
     next_attempt_at = 0, updated_at = ? WHERE id = ? AND account_id = ?`,
    serverId,
    Date.now(),
    draftId,
    accountId,
  );
};

export const removeOfflineDraft = async (accountId: string, draftId: string) => {
  const database = await getDatabase(accountId);
  const draft = await getOfflineDraft(accountId, draftId);
  if (draft && !['draft', 'failed', 'sent'].includes(draft.status)) {
    throw new Error('A queued item cannot be deleted until synchronization is resolved.');
  }
  await database.runAsync(
    'DELETE FROM offline_drafts WHERE id = ? AND account_id = ?',
    draftId,
    accountId,
  );
  if (draft?.fileUri) await FileSystem.deleteAsync(draft.fileUri, { idempotent: true });
};

export const clearExpiredOfflineData = async (accountId: string) => {
  const database = await getDatabase(accountId);
  const now = Date.now();
  const expiredFiles = await database.getAllAsync<FileRow>(
    `SELECT resource_id, course_id, uri, file_name, content_type, expires_at
     FROM offline_files WHERE account_id = ? AND expires_at <= ?`,
    accountId,
    now,
  );
  await Promise.all(expiredFiles.map((file) => FileSystem.deleteAsync(file.uri, { idempotent: true })));
  await database.runAsync(
    'DELETE FROM offline_files WHERE account_id = ? AND expires_at <= ?',
    accountId,
    now,
  );
  await database.runAsync(
    'DELETE FROM offline_cache WHERE account_id = ? AND expires_at <= ?',
    accountId,
    now,
  );
};

export const clearOfflineCourseData = async (accountId: string, courseId: string) => {
  const database = await getDatabase(accountId);
  const files = await database.getAllAsync<FileRow>(
    `SELECT resource_id, course_id, uri, file_name, content_type, expires_at
     FROM offline_files WHERE account_id = ? AND course_id = ?`,
    accountId,
    courseId,
  );
  await Promise.all(files.map((file) => FileSystem.deleteAsync(file.uri, { idempotent: true })));
  await database.runAsync(
    'DELETE FROM offline_files WHERE account_id = ? AND course_id = ?',
    accountId,
    courseId,
  );
  await database.runAsync(
    'DELETE FROM offline_cache WHERE account_id = ? AND course_id = ?',
    accountId,
    courseId,
  );
};

export const clearOfflineContent = async (accountId: string) => {
  const database = await getDatabase(accountId);
  const files = await database.getAllAsync<FileRow>(
    `SELECT resource_id, course_id, uri, file_name, content_type, expires_at
     FROM offline_files WHERE account_id = ?`,
    accountId,
  );
  await Promise.all(files.map((file) => FileSystem.deleteAsync(file.uri, { idempotent: true })));
  await database.runAsync('DELETE FROM offline_files WHERE account_id = ?', accountId);
  await database.runAsync('DELETE FROM offline_cache WHERE account_id = ?', accountId);
};

export const createMutationId = () => Crypto.randomUUID();
