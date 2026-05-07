<?php
/**
 * Harsha Vault — PHP 8.3 + SQLite REST API
 * Works on any shared Linux hosting with PHP 8.3
 * No MySQL required — uses built-in SQLite3
 *
 * Deploy: upload entire php-backend/ folder to your hosting public_html
 * Database file is stored outside webroot automatically (or falls back to same dir)
 */

declare(strict_types=1);

// ── CORS ──────────────────────────────────────────────────────────────────────
header('Content-Type: application/json; charset=utf-8');
header('Access-Control-Allow-Origin: *');
header('Access-Control-Allow-Methods: GET, POST, OPTIONS');
header('Access-Control-Allow-Headers: Content-Type, X-Vault-Key');

if ($_SERVER['REQUEST_METHOD'] === 'OPTIONS') {
    http_response_code(200);
    exit;
}

// ── DATABASE SETUP ────────────────────────────────────────────────────────────
function getDbPath(): string {
    // Try to store DB one level above webroot (more secure on shared hosting)
    $above = dirname(__DIR__, 1) . '/harsha_vault_data';
    if (is_dir($above) || @mkdir($above, 0700, true)) {
        return $above . '/vault.db';
    }
    // Fallback: same directory (still protected by .htaccess below)
    return __DIR__ . '/vault.db';
}

function getDb(): SQLite3 {
    static $db = null;
    if ($db !== null) return $db;

    $path = getDbPath();
    $db   = new SQLite3($path);
    $db->enableExceptions(true);
    $db->exec('PRAGMA journal_mode=WAL');
    $db->exec('PRAGMA foreign_keys=ON');

    $db->exec("
        CREATE TABLE IF NOT EXISTS vaults (
            vault_key TEXT PRIMARY KEY,
            created_at TEXT NOT NULL DEFAULT (datetime('now')),
            last_sync  TEXT NOT NULL DEFAULT (datetime('now'))
        );

        CREATE TABLE IF NOT EXISTS vault_data (
            id          INTEGER PRIMARY KEY AUTOINCREMENT,
            vault_key   TEXT    NOT NULL,
            data_type   TEXT    NOT NULL,
            record_id   TEXT    NOT NULL,
            payload     TEXT    NOT NULL,
            updated_at  TEXT    NOT NULL DEFAULT (datetime('now')),
            is_deleted  INTEGER NOT NULL DEFAULT 0,
            UNIQUE(vault_key, data_type, record_id),
            FOREIGN KEY(vault_key) REFERENCES vaults(vault_key) ON DELETE CASCADE
        );

        CREATE INDEX IF NOT EXISTS idx_vault_type ON vault_data(vault_key, data_type);
        CREATE INDEX IF NOT EXISTS idx_vault_updated ON vault_data(vault_key, updated_at);
    ");

    return $db;
}

// ── HELPERS ───────────────────────────────────────────────────────────────────
function json_out(mixed $data, int $code = 200): never {
    http_response_code($code);
    echo json_encode($data, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    exit;
}

function json_error(string $msg, int $code = 400): never {
    json_out(['error' => $msg], $code);
}

function get_vault_key(): string {
    $key = trim($_SERVER['HTTP_X_VAULT_KEY'] ?? '');
    if ($key === '') {
        // Also accept from query string for GET requests
        $key = trim($_GET['vault_key'] ?? '');
    }
    if (!preg_match('/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/', $key)) {
        json_error('Invalid or missing vault key. Format: XXXX-XXXX-XXXX', 401);
    }
    return $key;
}

function ensure_vault(SQLite3 $db, string $key): void {
    $stmt = $db->prepare('INSERT OR IGNORE INTO vaults(vault_key) VALUES(:k)');
    $stmt->bindValue(':k', $key);
    $stmt->execute();
}

function update_last_sync(SQLite3 $db, string $key): void {
    $stmt = $db->prepare("UPDATE vaults SET last_sync=datetime('now') WHERE vault_key=:k");
    $stmt->bindValue(':k', $key);
    $stmt->execute();
}

function body(): array {
    $raw = file_get_contents('php://input');
    if ($raw === '' || $raw === false) return [];
    $data = json_decode($raw, true);
    return is_array($data) ? $data : [];
}

// ── RATE LIMITING (simple file-based, per vault key) ──────────────────────────
function rate_limit(string $key): void {
    $dir  = sys_get_temp_dir() . '/hv_rl';
    @mkdir($dir, 0700, true);
    $file = $dir . '/' . md5($key) . '.txt';
    $now  = time();
    $window = 60;   // 1 minute window
    $limit  = 120;  // 120 requests per minute

    $requests = [];
    if (file_exists($file)) {
        $data = @file_get_contents($file);
        if ($data) $requests = array_filter(explode(',', $data), fn($t) => (int)$t > $now - $window);
    }
    if (count($requests) >= $limit) {
        json_error('Rate limit exceeded. Please slow down.', 429);
    }
    $requests[] = $now;
    @file_put_contents($file, implode(',', $requests), LOCK_EX);
}

// ── ROUTER ────────────────────────────────────────────────────────────────────
$method = $_SERVER['REQUEST_METHOD'];
$action = $_GET['action'] ?? '';

try {
    $db = getDb();

    match (true) {

        // ── HEALTH CHECK ──────────────────────────────────────────────────────
        $action === 'health' => json_out([
            'status'  => 'ok',
            'app'     => 'Harsha Vault API',
            'version' => '1.0',
            'php'     => PHP_VERSION,
            'time'    => date('c'),
        ]),

        // ── CREATE / VERIFY VAULT KEY ─────────────────────────────────────────
        $action === 'create_vault' && $method === 'POST' => (function() use ($db): never {
            $data = body();
            $key  = strtoupper(trim($data['vault_key'] ?? ''));
            if (!preg_match('/^[A-Z0-9]{4}-[A-Z0-9]{4}-[A-Z0-9]{4}$/', $key)) {
                json_error('Invalid vault key format. Use XXXX-XXXX-XXXX');
            }
            ensure_vault($db, $key);
            $stmt = $db->prepare('SELECT created_at, last_sync FROM vaults WHERE vault_key=:k');
            $stmt->bindValue(':k', $key);
            $row = $stmt->execute()->fetchArray(SQLITE3_ASSOC);
            json_out(['ok' => true, 'vault_key' => $key, 'vault' => $row]);
        })(),

        // ── PUSH (upload all data from device) ────────────────────────────────
        $action === 'push' && $method === 'POST' => (function() use ($db): never {
            $key  = get_vault_key();
            rate_limit($key);
            $data = body();

            ensure_vault($db, $key);

            $types = ['accounts','loans','transactions','investments','insurances','budgets'];
            $db->exec('BEGIN');
            try {
                foreach ($types as $type) {
                    $records = $data[$type] ?? [];
                    if (!is_array($records)) continue;

                    foreach ($records as $record) {
                        if (!isset($record['id'])) continue;
                        $rid     = (string)$record['id'];
                        $payload = json_encode($record, JSON_UNESCAPED_UNICODE);
                        $stmt    = $db->prepare("
                            INSERT INTO vault_data(vault_key, data_type, record_id, payload, updated_at)
                            VALUES(:k, :t, :r, :p, datetime('now'))
                            ON CONFLICT(vault_key, data_type, record_id)
                            DO UPDATE SET payload=excluded.payload, updated_at=excluded.updated_at, is_deleted=0
                        ");
                        $stmt->bindValue(':k', $key);
                        $stmt->bindValue(':t', $type);
                        $stmt->bindValue(':r', $rid);
                        $stmt->bindValue(':p', $payload);
                        $stmt->execute();
                    }
                }

                // Handle deletions
                $deleted = $data['deleted'] ?? [];
                if (is_array($deleted)) {
                    foreach ($deleted as $del) {
                        if (!isset($del['type'], $del['id'])) continue;
                        $stmt = $db->prepare("
                            UPDATE vault_data SET is_deleted=1, updated_at=datetime('now')
                            WHERE vault_key=:k AND data_type=:t AND record_id=:r
                        ");
                        $stmt->bindValue(':k', $key);
                        $stmt->bindValue(':t', $del['type']);
                        $stmt->bindValue(':r', (string)$del['id']);
                        $stmt->execute();
                    }
                }

                update_last_sync($db, $key);
                $db->exec('COMMIT');
            } catch (Throwable $e) {
                $db->exec('ROLLBACK');
                throw $e;
            }

            json_out(['ok' => true, 'synced_at' => date('c')]);
        })(),

        // ── PULL (download latest data to device) ─────────────────────────────
        $action === 'pull' && ($method === 'GET' || $method === 'POST') => (function() use ($db): never {
            $key = get_vault_key();
            rate_limit($key);

            ensure_vault($db, $key);

            $since = $_GET['since'] ?? '1970-01-01T00:00:00';

            $stmt = $db->prepare("
                SELECT data_type, record_id, payload, is_deleted, updated_at
                FROM vault_data
                WHERE vault_key=:k AND updated_at > :since
                ORDER BY updated_at ASC
            ");
            $stmt->bindValue(':k', $key);
            $stmt->bindValue(':since', $since);
            $result = $stmt->execute();

            $out     = ['accounts'=>[],'loans'=>[],'transactions'=>[],'investments'=>[],'insurances'=>[],'budgets'=>[]];
            $deleted = [];

            while ($row = $result->fetchArray(SQLITE3_ASSOC)) {
                $type = $row['data_type'];
                if ($row['is_deleted']) {
                    $deleted[] = ['type' => $type, 'id' => $row['record_id']];
                    continue;
                }
                $record = json_decode($row['payload'], true);
                if ($record && isset($out[$type])) {
                    $out[$type][] = $record;
                }
            }

            update_last_sync($db, $key);

            $stmt2 = $db->prepare('SELECT last_sync FROM vaults WHERE vault_key=:k');
            $stmt2->bindValue(':k', $key);
            $vaultRow = $stmt2->execute()->fetchArray(SQLITE3_ASSOC);

            json_out([
                'ok'        => true,
                'data'      => $out,
                'deleted'   => $deleted,
                'synced_at' => $vaultRow['last_sync'] ?? date('c'),
            ]);
        })(),

        // ── FULL PULL (get all data, no since filter) ─────────────────────────
        $action === 'pull_all' && ($method === 'GET' || $method === 'POST') => (function() use ($db): never {
            $key = get_vault_key();
            rate_limit($key);

            ensure_vault($db, $key);

            $stmt = $db->prepare("
                SELECT data_type, record_id, payload
                FROM vault_data
                WHERE vault_key=:k AND is_deleted=0
                ORDER BY updated_at ASC
            ");
            $stmt->bindValue(':k', $key);
            $result = $stmt->execute();

            $out = ['accounts'=>[],'loans'=>[],'transactions'=>[],'investments'=>[],'insurances'=>[],'budgets'=>[]];

            while ($row = $result->fetchArray(SQLITE3_ASSOC)) {
                $type   = $row['data_type'];
                $record = json_decode($row['payload'], true);
                if ($record && isset($out[$type])) {
                    $out[$type][] = $record;
                }
            }

            update_last_sync($db, $key);

            json_out(['ok' => true, 'data' => $out, 'synced_at' => date('c')]);
        })(),

        // ── DELETE VAULT (wipe all data) ──────────────────────────────────────
        $action === 'delete_vault' && $method === 'POST' => (function() use ($db): never {
            $key = get_vault_key();
            $stmt = $db->prepare('DELETE FROM vaults WHERE vault_key=:k');
            $stmt->bindValue(':k', $key);
            $stmt->execute();
            json_out(['ok' => true, 'message' => 'Vault deleted']);
        })(),

        // ── FALLBACK ──────────────────────────────────────────────────────────
        default => json_error('Unknown action: ' . htmlspecialchars($action), 404),
    };

} catch (Throwable $e) {
    json_error('Server error: ' . $e->getMessage(), 500);
}
