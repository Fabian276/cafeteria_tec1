import mysql, { type Pool, type PoolConnection, type PoolOptions, type ResultSetHeader } from "mysql2/promise";

// pool o conexion, los dos tienen query
export type Db = Pool | PoolConnection;
export type { Pool };

export type DbConfig = {
  host: string;
  port: number;
  user: string;
  password: string;
  database: string;
};

export function configFromEnv(env: NodeJS.ProcessEnv = process.env, database?: string): DbConfig {
  return {
    host: env.DB_HOST || "127.0.0.1",
    port: Number(env.DB_PORT || 3306),
    user: env.DB_USER || "root",
    password: env.DB_PASSWORD ?? "",
    database: database ?? (env.DB_NAME || "cafeteria_tec"),
  };
}

export function createPool(config: DbConfig, extra: PoolOptions = {}): Pool {
  const pool = mysql.createPool({
    ...config,
    charset: "utf8mb4",
    connectionLimit: 10,
    dateStrings: true,
    decimalNumbers: true, // SUM() regresa numero y no texto
    // MySQL en la nube: DB_SSL=true activa TLS (valida el certificado del servidor)
    ...(process.env.DB_SSL === "true" ? { ssl: { minVersion: "TLSv1.2", rejectUnauthorized: true } } : {}),
    ...extra,
  });
  // fechas siempre en utc
  pool.pool.on("connection", (conn) => {
    conn.query("SET time_zone = '+00:00'");
  });
  return pool;
}

export async function all<T>(db: Db, sql: string, params: unknown[] = []): Promise<T[]> {
  const [rows] = await db.query(sql, params);
  return rows as T[];
}

export async function one<T>(db: Db, sql: string, params: unknown[] = []): Promise<T | undefined> {
  const rows = await all<T>(db, sql, params);
  return rows[0];
}

export async function run(db: Db, sql: string, params: unknown[] = []): Promise<ResultSetHeader> {
  const [result] = await db.query(sql, params);
  return result as ResultSetHeader;
}

// transaccion, hace rollback si fn lanza error
export async function transaction<T>(pool: Pool, fn: (conn: PoolConnection) => Promise<T>): Promise<T> {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const result = await fn(conn);
    await conn.commit();
    return result;
  } catch (e) {
    await conn.rollback();
    throw e;
  } finally {
    conn.release();
  }
}

export const SCHEMA: string[] = [
  `CREATE TABLE IF NOT EXISTS users (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    email VARCHAR(120) NOT NULL,
    password_hash VARCHAR(255) NOT NULL,
    role ENUM('student','staff','admin') NOT NULL DEFAULT 'student',
    email_verified_at DATETIME NULL,
    verify_token_hash CHAR(64) NULL,
    verify_expires_at BIGINT NULL,
    verify_sent_at BIGINT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE KEY uq_users_email (email)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS sessions (
    token_hash CHAR(64) PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    expires_at BIGINT NOT NULL,
    KEY idx_sessions_user (user_id),
    CONSTRAINT fk_sessions_user FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS categories (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    name VARCHAR(80) NOT NULL,
    sort INT NOT NULL DEFAULT 0,
    UNIQUE KEY uq_categories_name (name)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS products (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    category_id INT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    description VARCHAR(200) NOT NULL DEFAULT '',
    price_cents INT UNSIGNED NOT NULL,
    emoji VARCHAR(16) NOT NULL DEFAULT '🍽️',
    stock INT UNSIGNED NULL,
    available TINYINT(1) NOT NULL DEFAULT 1,
    image_data MEDIUMTEXT NULL,
    image_at INT UNSIGNED NULL,
    sizes TEXT NULL,
    cancelable TINYINT(1) NOT NULL DEFAULT 0,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_products_category (category_id),
    CONSTRAINT fk_products_category FOREIGN KEY (category_id) REFERENCES categories(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS orders (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    user_id INT UNSIGNED NOT NULL,
    status ENUM('pendiente','preparando','listo','entregado','cancelado') NOT NULL DEFAULT 'pendiente',
    total_cents INT UNSIGNED NOT NULL,
    notes VARCHAR(600) NOT NULL DEFAULT '',
    pay_method VARCHAR(20) NOT NULL DEFAULT 'caja',
    integrity_hash CHAR(64) NULL,
    digital_signature TEXT NULL,
    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
    KEY idx_orders_user (user_id),
    KEY idx_orders_status (status),
    CONSTRAINT fk_orders_user FOREIGN KEY (user_id) REFERENCES users(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
  `CREATE TABLE IF NOT EXISTS order_items (
    id INT UNSIGNED AUTO_INCREMENT PRIMARY KEY,
    order_id INT UNSIGNED NOT NULL,
    product_id INT UNSIGNED NOT NULL,
    name VARCHAR(80) NOT NULL,
    unit_price_cents INT UNSIGNED NOT NULL,
    quantity INT UNSIGNED NOT NULL,
    size VARCHAR(20) NOT NULL DEFAULT '',
    cancelable TINYINT(1) NOT NULL DEFAULT 0,
    cancelled TINYINT(1) NOT NULL DEFAULT 0,
    KEY idx_items_order (order_id),
    CONSTRAINT fk_items_order FOREIGN KEY (order_id) REFERENCES orders(id) ON DELETE CASCADE,
    CONSTRAINT fk_items_product FOREIGN KEY (product_id) REFERENCES products(id)
  ) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4`,
];

// columnas agregadas despues de la primera version: se crean si la tabla ya existia
// el cuarto valor es un SQL que corre una sola vez, justo al crear la columna
const ADDED_COLUMNS: [table: string, column: string, definition: string, backfill?: string][] = [
  [
    "users",
    "email_verified_at",
    "DATETIME NULL",
    // las cuentas anteriores a la verificacion por correo siguen activas
    "UPDATE users SET email_verified_at = created_at",
  ],
  ["users", "verify_token_hash", "CHAR(64) NULL"],
  ["users", "verify_expires_at", "BIGINT NULL"],
  ["users", "verify_sent_at", "BIGINT NULL"],
  ["products", "image_data", "MEDIUMTEXT NULL"],
  ["products", "image_at", "INT UNSIGNED NULL"],
  ["products", "sizes", "TEXT NULL"],
  [
    "products",
    "cancelable",
    "TINYINT(1) NOT NULL DEFAULT 0",
    // los snacks que ya existian no requieren preparacion
    "UPDATE products SET cancelable = 1 WHERE category_id IN (SELECT id FROM categories WHERE name = 'Postres y snacks')",
  ],
  ["order_items", "size", "VARCHAR(20) NOT NULL DEFAULT ''"],
  ["order_items", "cancelable", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["order_items", "cancelled", "TINYINT(1) NOT NULL DEFAULT 0"],
  ["orders", "integrity_hash", "CHAR(64) NULL"],
  ["orders", "digital_signature", "TEXT NULL"],
];

export async function ensureSchema(pool: Pool): Promise<void> {
  for (const stmt of SCHEMA) await pool.query(stmt);
  // Amplía notes en bases ya existentes para guardar notas cifradas con AES-256-GCM
  await pool.query("ALTER TABLE orders MODIFY COLUMN notes VARCHAR(600) NOT NULL DEFAULT ''").catch(() => {});
  for (const [table, column, definition, backfill] of ADDED_COLUMNS) {
    const [rows] = await pool.query(
      "SELECT COUNT(*) AS n FROM information_schema.COLUMNS WHERE TABLE_SCHEMA = DATABASE() AND TABLE_NAME = ? AND COLUMN_NAME = ?",
      [table, column],
    );
    if (Number((rows as { n: number }[])[0].n) > 0) continue;
    try {
      await pool.query(`ALTER TABLE ${table} ADD COLUMN ${column} ${definition}`);
    } catch (e) {
      // otra instancia la creo al mismo tiempo (error 1060: columna duplicada)
      if ((e as { errno?: number }).errno !== 1060) throw e;
      continue;
    }
    if (backfill) await pool.query(backfill);
  }
}

// orden para borrar, primero las tablas hijas
export const TABLES_DROP_ORDER = ["order_items", "orders", "products", "categories", "sessions", "users"];