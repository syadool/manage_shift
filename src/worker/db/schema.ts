import { sql } from "drizzle-orm";
import { index, integer, primaryKey, sqliteTable, text, uniqueIndex } from "drizzle-orm/sqlite-core";
import type { CommittedRow } from "../../shared/importing";
import { PAY_DAY_SHIFTS } from "../../shared/payday";

const id = () => text("id").primaryKey();
const createdAt = () =>
  integer("created_at", { mode: "timestamp" }).notNull().default(sql`(unixepoch())`);
const userRef = () =>
  text("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" });

/** 認証はパスキー (WebAuthn) のみ。パスワード・メールは保持しない */
export const users = sqliteTable("users", {
  id: id(),
  /** パスキー登録時に表示される名前 (パスワードマネージャ上の識別用) */
  displayName: text("display_name").notNull(),
  createdAt: createdAt(),
});

export const passkeys = sqliteTable(
  "passkeys",
  {
    /** credential ID (base64url) */
    id: id(),
    userId: userRef(),
    /** COSE 公開鍵 (base64url) */
    publicKey: text("public_key").notNull(),
    counter: integer("counter").notNull().default(0),
    transports: text("transports", { mode: "json" }).$type<string[]>(),
    deviceType: text("device_type", { enum: ["singleDevice", "multiDevice"] }).notNull(),
    backedUp: integer("backed_up", { mode: "boolean" }).notNull(),
    /** 利用者が付ける名前 (例: iPhone) */
    name: text("name").notNull(),
    createdAt: createdAt(),
    lastUsedAt: integer("last_used_at", { mode: "timestamp" }),
  },
  (t) => [index("passkeys_user_idx").on(t.userId)],
);

/** WebAuthn のチャレンジ。1回限り・短時間で失効 */
export const authChallenges = sqliteTable("auth_challenges", {
  id: id(),
  challenge: text("challenge").notNull(),
  kind: text("kind", { enum: ["register", "login", "add"] }).notNull(),
  /** register: 作成予定のユーザー ID / add: ログイン中のユーザー ID */
  userId: text("user_id"),
  displayName: text("display_name"),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
});

export const sessions = sqliteTable(
  "sessions",
  {
    /** セッショントークンの SHA-256 (hex)。トークン自体は保存しない */
    id: id(),
    userId: userRef(),
    expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const settings = sqliteTable("settings", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  hourlyWage: integer("hourly_wage").notNull().default(0),
  transportPerDay: integer("transport_per_day").notNull().default(0),
  incomeWallYen: integer("income_wall_yen"),
  wallLabel: text("wall_label"),
  /** 交通費を年収の壁の判定に含めるか */
  includeTransportInWall: integer("include_transport_in_wall", { mode: "boolean" })
    .notNull()
    .default(false),
  /** 給料日 1〜31 (31 = 末日)。null = 使わない */
  payDay: integer("pay_day"),
  /** 締め日 1〜31 (31 = 末締め) */
  closingDay: integer("closing_day").notNull().default(31),
  /** 0 = 当月 / 1 = 翌月 / 2 = 翌々月払い */
  payMonthOffset: integer("pay_month_offset").notNull().default(1),
  /** 給料日が土日のとき */
  payDayShift: text("pay_day_shift", { enum: PAY_DAY_SHIFTS }).notNull().default("before"),
});

export const members = sqliteTable(
  "members",
  {
    id: id(),
    userId: userRef(),
    name: text("name").notNull(),
    /** OCR で読んだ名前の揺れ (JSON 配列) */
    aliases: text("aliases", { mode: "json" }).$type<string[]>().notNull().default(sql`'[]'`),
    isMe: integer("is_me", { mode: "boolean" }).notNull().default(false),
    createdAt: createdAt(),
  },
  (t) => [index("members_user_idx").on(t.userId)],
);

/**
 * メンバーの名前・別名を正規化したもの (normalizeName)。
 * ユーザー内で一意にし、同時リクエストでも重複した名前を DB が拒否するようにする。
 * members の書き込みと同じ batch (トランザクション) で更新する
 */
export const memberNames = sqliteTable(
  "member_names",
  {
    userId: userRef(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    normalized: text("normalized").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.userId, t.normalized] }),
    index("member_names_member_idx").on(t.memberId),
  ],
);

export const shiftCodes = sqliteTable(
  "shift_codes",
  {
    id: id(),
    userId: userRef(),
    symbol: text("symbol").notNull(),
    /** "HH:MM" */
    startTime: text("start_time"),
    endTime: text("end_time"),
    breakMinutes: integer("break_minutes").notNull().default(0),
    isOff: integer("is_off", { mode: "boolean" }).notNull().default(false),
  },
  (t) => [uniqueIndex("shift_codes_user_symbol_uq").on(t.userId, t.symbol)],
);

export const shifts = sqliteTable(
  "shifts",
  {
    id: id(),
    userId: userRef(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** "YYYY-MM-DD" */
    date: text("date").notNull(),
    shiftCodeId: text("shift_code_id").references(() => shiftCodes.id, { onDelete: "set null" }),
    /** "HH:MM"。end < start なら日跨ぎ */
    startTime: text("start_time").notNull(),
    endTime: text("end_time").notNull(),
    breakMinutes: integer("break_minutes").notNull().default(0),
    source: text("source", { enum: ["ocr", "manual"] }).notNull(),
  },
  (t) => [
    index("shifts_user_date_idx").on(t.userId, t.date),
    index("shifts_member_date_idx").on(t.memberId, t.date),
  ],
);

/**
 * 画像から読み取ったが、記号表に無い記号だったシフト。時間が決まらないので shifts とは別に持つ
 * (給与・勤務時間の計算には含めない)。あとで記号表に追加されたら shifts に移す
 */
export const unknownShifts = sqliteTable(
  "unknown_shifts",
  {
    id: id(),
    userId: userRef(),
    memberId: text("member_id")
      .notNull()
      .references(() => members.id, { onDelete: "cascade" }),
    /** "YYYY-MM-DD" */
    date: text("date").notNull(),
    /** 読み取った記号 (そのまま) */
    symbol: text("symbol").notNull(),
  },
  (t) => [
    index("unknown_shifts_user_date_idx").on(t.userId, t.date),
    index("unknown_shifts_member_date_idx").on(t.memberId, t.date),
  ],
);

export const imports = sqliteTable(
  "imports",
  {
    id: id(),
    userId: userRef(),
    r2Key: text("r2_key").notNull(),
    /** "YYYY-MM" */
    targetMonth: text("target_month"),
    status: text("status", { enum: ["uploaded", "parsing", "parsed", "committing", "committed", "failed"] }).notNull(),
    rawResult: text("raw_result", { mode: "json" }),
    /** 画像の MIME タイプ */
    contentType: text("content_type").notNull().default("image/jpeg"),
    /** 読み取り (Claude API 呼び出し) の回数。費用の上限管理に使う */
    parseAttempts: integer("parse_attempts").notNull().default(0),
    /** 直近の読み取り失敗の理由 */
    error: text("error"),
    /**
     * 最後に始めた読み取りの識別子。結果はこれが一致するときだけ保存する
     * (同時に読み取ったとき、古い読み取りの結果で上書きしないため)
     */
    parseToken: text("parse_token"),
    /** 最後に読み取りを始めた時刻。読み取り中のまま止まったものを見分けるのに使う */
    parseStartedAt: integer("parse_started_at", { mode: "timestamp" }),
    /**
     * 確定したときの行ごとの保存先と記号 (取り込まなかった行は含まない)。
     * 確定後に開き直して直せるようにするのと、直したときに前回の保存先のシフトを消すのに使う
     */
    committedRows: text("committed_rows", { mode: "json" }).$type<CommittedRow[]>(),
    createdAt: createdAt(),
  },
  (t) => [index("imports_user_created_idx").on(t.userId, t.createdAt)],
);

/**
 * Google カレンダー連携。自分のシフトをアプリ専用のカレンダーに書き込む。
 * リフレッシュトークンは TOKEN_ENCRYPTION_KEY で暗号化して保存する
 */
export const gcalConnections = sqliteTable("gcal_connections", {
  userId: text("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  /** AES-GCM で暗号化したリフレッシュトークン (base64url) */
  refreshTokenEnc: text("refresh_token_enc").notNull(),
  /** アプリが作ったカレンダーの ID。未作成なら null */
  calendarId: text("calendar_id"),
  /** reauth_required: トークンが失効・取り消され、再連携が必要 */
  status: text("status", { enum: ["active", "reauth_required"] }).notNull().default("active"),
  /**
   * 未反映の変更の世代。変更のたびに +1 し、同期を始めた時点の値のままなら同期後に 0 に戻す
   * (同期中に入った変更を取りこぼさないため)
   */
  dirty: integer("dirty").notNull().default(0),
  /** 予定のタイトル: symbol = シフトの記号 / workplace = バイト先名 */
  titleMode: text("title_mode", { enum: ["symbol", "workplace"] }).notNull().default("symbol"),
  workplaceName: text("workplace_name"),
  lastSyncedAt: integer("last_synced_at", { mode: "timestamp" }),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

/** Google の OAuth 認可の state。1回限り・短時間で失効。state 自体は保存せず SHA-256 のみ */
export const oauthStates = sqliteTable("oauth_states", {
  id: id(),
  userId: userRef(),
  /** PKCE の code_verifier */
  codeVerifier: text("code_verifier").notNull(),
  expiresAt: integer("expires_at", { mode: "timestamp" }).notNull(),
});
