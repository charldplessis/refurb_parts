require('dotenv').config();
const express = require('express');
const mysql = require('mysql2/promise');
const path = require('path');
const cors = require('cors');
const fs = require('fs');

// ── Device registry (in-memory from lookup.csv) ───────────────
const deviceRegistry = new Map();
const csvPath = path.join(__dirname, 'lookup.csv');
if (fs.existsSync(csvPath)) {
  const lines = fs.readFileSync(csvPath, 'utf-8').split('\n');
  for (let i = 1; i < lines.length; i++) {
    const line = lines[i].trim();
    if (!line) continue;
    const [imei1, imei2, serial, colour] = line.split(',');
    if (serial && serial.trim()) {
      deviceRegistry.set(serial.trim(), {
        imei1: imei1?.trim() || null,
        imei2: imei2?.trim() || null,
        colour: colour?.trim() || null,
      });
    }
  }
  console.log(`Device registry loaded: ${deviceRegistry.size} devices`);
}

const app = express();
const PORT = process.env.PORT || 3000;

app.use(cors());
app.use(express.json());

// ── DB connection pool ────────────────────────────────────────
const poolConfig = process.env.MYSQL_URL
  ? { uri: process.env.MYSQL_URL, waitForConnections: true, connectionLimit: 10 }
  : {
      host: process.env.MYSQLHOST || process.env.DB_HOST || 'localhost',
      port: parseInt(process.env.MYSQLPORT || process.env.DB_PORT || '3306'),
      user: process.env.MYSQLUSER || process.env.DB_USER || 'root',
      password: process.env.MYSQLPASSWORD || process.env.DB_PASSWORD || '',
      database: process.env.MYSQLDATABASE || process.env.DB_NAME || 'loopcare_parts',
      waitForConnections: true,
      connectionLimit: 10,
      connectTimeout: 20000,
    };

const pool = mysql.createPool(poolConfig);

// ── Init DB ───────────────────────────────────────────────────
async function initDB() {
  const conn = await pool.getConnection();
  try {
    await conn.query(`
      CREATE TABLE IF NOT EXISTS device_types (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS damage_types (
        id INT AUTO_INCREMENT PRIMARY KEY,
        name VARCHAR(100) NOT NULL
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS parts (
        id INT AUTO_INCREMENT PRIMARY KEY,
        damage_type_id INT NOT NULL,
        name VARCHAR(100) NOT NULL,
        FOREIGN KEY (damage_type_id) REFERENCES damage_types(id) ON DELETE CASCADE
      )
    `);

    await conn.query(`
      CREATE TABLE IF NOT EXISTS devices (
        id INT AUTO_INCREMENT PRIMARY KEY,
        serial_number VARCHAR(100) UNIQUE NOT NULL,
        imei1 VARCHAR(30),
        imei2 VARCHAR(30),
        colour VARCHAR(50),
        model_name VARCHAR(100),
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
      )
    `);
    try { await conn.query(`ALTER TABLE devices ADD COLUMN IF NOT EXISTS colour VARCHAR(50)`); } catch {}

    await conn.query(`
      CREATE TABLE IF NOT EXISTS repair_logs (
        id INT AUTO_INCREMENT PRIMARY KEY,
        device_type_id INT NOT NULL,
        serial_number VARCHAR(100) NOT NULL,
        review_date DATE NOT NULL,
        loop_care BOOLEAN DEFAULT FALSE,
        notes TEXT,
        customer_name VARCHAR(100),
        customer_contact VARCHAR(100),
        repair_completed_date DATE,
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
        FOREIGN KEY (device_type_id) REFERENCES device_types(id)
      )
    `);

    // Migrate: add columns to repair_logs if they don't exist yet
    const alterCols = [
      `ALTER TABLE repair_logs ADD COLUMN IF NOT EXISTS loop_care BOOLEAN DEFAULT FALSE`,
      `ALTER TABLE repair_logs ADD COLUMN IF NOT EXISTS notes TEXT`,
      `ALTER TABLE repair_logs ADD COLUMN IF NOT EXISTS customer_name VARCHAR(100)`,
      `ALTER TABLE repair_logs ADD COLUMN IF NOT EXISTS customer_contact VARCHAR(100)`,
      `ALTER TABLE repair_logs ADD COLUMN IF NOT EXISTS repair_completed_date DATE`,
    ];
    for (const sql of alterCols) {
      try { await conn.query(sql); } catch {}
    }

    await conn.query(`
      CREATE TABLE IF NOT EXISTS repair_log_items (
        id INT AUTO_INCREMENT PRIMARY KEY,
        repair_log_id INT NOT NULL,
        damage_type_id INT NOT NULL,
        part_id INT,
        action ENUM('repaired','replaced') NOT NULL,
        FOREIGN KEY (repair_log_id) REFERENCES repair_logs(id) ON DELETE CASCADE,
        FOREIGN KEY (damage_type_id) REFERENCES damage_types(id),
        FOREIGN KEY (part_id) REFERENCES parts(id)
      )
    `);

    // Seed only if device_types is empty
    const [[{ cnt }]] = await conn.query('SELECT COUNT(*) as cnt FROM device_types');
    if (cnt === 0) {
      await conn.query(`INSERT INTO device_types (name) VALUES ('The Loop'), ('The Loop Phone')`);

      const damageTypes = [
        'Battery', 'Bottom Housing', 'Box', 'Box Label', 'Casing',
        'Casing Damage', 'Charger', 'Charging port', 'Damaged button',
        'LCD and Charging port', 'LCD Damage', 'Not powering on', 'PCB',
        'Rubber Foot', 'Safety Label', 'Screen', 'Software',
        'Speaker not working', 'Speakers', 'Top Housing', 'Water Damage',
      ];
      for (const name of damageTypes) {
        await conn.query('INSERT INTO damage_types (name) VALUES (?)', [name]);
      }
    }

    // Ensure device type names are correctly capitalised
    await conn.query(`UPDATE device_types SET name = 'The Loop' WHERE LOWER(name) = 'the loop'`);
    await conn.query(`UPDATE device_types SET name = 'The Loop Phone' WHERE LOWER(name) = 'the loop phone'`);

    console.log('Database initialized');
  } finally {
    conn.release();
  }
}

// ── Device Types ──────────────────────────────────────────────
app.get('/api/device-types', async (req, res) => {
  try {
    const [rows] = await pool.query('SELECT * FROM device_types ORDER BY name');
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/device-types', async (req, res) => {
  try {
    const { name } = req.body;
    const [result] = await pool.query('INSERT INTO device_types (name) VALUES (?)', [name]);
    res.json({ id: result.insertId, name });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/device-types/:id', async (req, res) => {
  try {
    const { name } = req.body;
    await pool.query('UPDATE device_types SET name = ? WHERE id = ?', [name, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/device-types/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM device_types WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Damage Types ──────────────────────────────────────────────
app.get('/api/damage-types', async (req, res) => {
  try {
    const [damageTypes] = await pool.query('SELECT * FROM damage_types ORDER BY name');
    const [parts] = await pool.query('SELECT * FROM parts ORDER BY name');
    for (const dt of damageTypes) {
      dt.parts = parts.filter(p => p.damage_type_id === dt.id);
    }
    res.json(damageTypes);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/damage-types', async (req, res) => {
  try {
    const { name } = req.body;
    const [result] = await pool.query('INSERT INTO damage_types (name) VALUES (?)', [name]);
    res.json({ id: result.insertId, name, parts: [] });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/damage-types/:id', async (req, res) => {
  try {
    const { name } = req.body;
    await pool.query('UPDATE damage_types SET name = ? WHERE id = ?', [name, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/damage-types/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM damage_types WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Parts ─────────────────────────────────────────────────────
app.get('/api/parts', async (req, res) => {
  try {
    const { damage_type_id } = req.query;
    const query = damage_type_id
      ? 'SELECT * FROM parts WHERE damage_type_id = ? ORDER BY name'
      : 'SELECT * FROM parts ORDER BY name';
    const params = damage_type_id ? [damage_type_id] : [];
    const [rows] = await pool.query(query, params);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/parts', async (req, res) => {
  try {
    const { damage_type_id, name } = req.body;
    const [result] = await pool.query(
      'INSERT INTO parts (damage_type_id, name) VALUES (?, ?)',
      [damage_type_id, name]
    );
    res.json({ id: result.insertId, damage_type_id, name });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.put('/api/parts/:id', async (req, res) => {
  try {
    const { name } = req.body;
    await pool.query('UPDATE parts SET name = ? WHERE id = ?', [name, req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/parts/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM parts WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Devices (registry — served from in-memory Map) ───────────
app.get('/api/devices', (req, res) => {
  res.json({ count: deviceRegistry.size });
});

app.get('/api/devices/lookup', (req, res) => {
  const serial = (req.query.serial || '').trim();
  const device = deviceRegistry.get(serial);
  res.json(device || null);
});

app.post('/api/devices/import', async (req, res) => {
  try {
    const { devices } = req.body;
    if (!devices || devices.length === 0) return res.json({ imported: 0 });

    const batchSize = 500;
    let imported = 0;
    for (let i = 0; i < devices.length; i += batchSize) {
      const batch = devices.slice(i, i + batchSize).filter(d => d.serial_number);
      if (batch.length === 0) continue;
      const placeholders = batch.map(() => '(?,?,?,?)').join(',');
      const values = batch.flatMap(d => [
        d.serial_number,
        d.imei1 || null,
        d.imei2 || null,
        d.colour || null,
      ]);
      await pool.query(
        `INSERT INTO devices (serial_number, imei1, imei2, colour) VALUES ${placeholders}
         ON DUPLICATE KEY UPDATE
           imei1 = VALUES(imei1), imei2 = VALUES(imei2), colour = VALUES(colour)`,
        values
      );
      imported += batch.length;
    }
    res.json({ imported });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/devices/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM devices WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Repair Logs ───────────────────────────────────────────────
app.get('/api/repair-logs', async (req, res) => {
  try {
    const [logs] = await pool.query(`
      SELECT rl.*, dt.name AS device_type_name
      FROM repair_logs rl
      JOIN device_types dt ON dt.id = rl.device_type_id
      ORDER BY rl.review_date DESC, rl.created_at DESC
    `);
    for (const log of logs) {
      const [items] = await pool.query(`
        SELECT rli.*, dmt.name AS damage_type_name, p.name AS part_name
        FROM repair_log_items rli
        JOIN damage_types dmt ON dmt.id = rli.damage_type_id
        LEFT JOIN parts p ON p.id = rli.part_id
        WHERE rli.repair_log_id = ?
      `, [log.id]);
      log.items = items;
    }
    res.json(logs);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.post('/api/repair-logs', async (req, res) => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const {
      device_type_id, serial_number, review_date, items = [],
      loop_care = false, notes = '', customer_name = '', customer_contact = '',
    } = req.body;
    const [result] = await conn.query(
      `INSERT INTO repair_logs
         (device_type_id, serial_number, review_date, loop_care, notes, customer_name, customer_contact)
       VALUES (?, ?, ?, ?, ?, ?, ?)`,
      [device_type_id, serial_number, review_date, loop_care ? 1 : 0, notes, customer_name, customer_contact]
    );
    const logId = result.insertId;
    for (const item of items) {
      await conn.query(
        'INSERT INTO repair_log_items (repair_log_id, damage_type_id, part_id, action) VALUES (?, ?, ?, ?)',
        [logId, item.damage_type_id, item.part_id || null, item.action]
      );
    }
    await conn.commit();
    res.json({ id: logId });
  } catch (err) {
    await conn.rollback();
    res.status(500).json({ error: err.message });
  } finally {
    conn.release();
  }
});

app.put('/api/repair-logs/:id', async (req, res) => {
  try {
    const {
      loop_care, notes, customer_name, customer_contact, repair_completed_date,
    } = req.body;
    await pool.query(
      `UPDATE repair_logs SET
         loop_care = ?, notes = ?, customer_name = ?,
         customer_contact = ?, repair_completed_date = ?
       WHERE id = ?`,
      [loop_care ? 1 : 0, notes || null, customer_name || null,
       customer_contact || null, repair_completed_date || null, req.params.id]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.delete('/api/repair-logs/:id', async (req, res) => {
  try {
    await pool.query('DELETE FROM repair_logs WHERE id = ?', [req.params.id]);
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Dashboard ─────────────────────────────────────────────────
app.get('/api/dashboard', async (req, res) => {
  try {
    const month = req.query.month || new Date().toISOString().slice(0, 7);
    const [year, mon] = month.split('-');
    const start = `${year}-${mon}-01`;
    const end = `${year}-${mon}-31`;

    const [[{ total_repairs }]] = await pool.query(
      `SELECT COUNT(*) as total_repairs FROM repair_logs WHERE review_date BETWEEN ? AND ?`,
      [start, end]
    );
    const [[{ total_items }]] = await pool.query(
      `SELECT COUNT(*) as total_items FROM repair_log_items rli
       JOIN repair_logs rl ON rl.id = rli.repair_log_id
       WHERE rl.review_date BETWEEN ? AND ?`,
      [start, end]
    );
    const [byDevice] = await pool.query(
      `SELECT dt.name, COUNT(rl.id) as count
       FROM repair_logs rl
       JOIN device_types dt ON dt.id = rl.device_type_id
       WHERE rl.review_date BETWEEN ? AND ?
       GROUP BY dt.id, dt.name ORDER BY count DESC`,
      [start, end]
    );
    const [byDamage] = await pool.query(
      `SELECT dmt.name, COUNT(rli.id) as count
       FROM repair_log_items rli
       JOIN repair_logs rl ON rl.id = rli.repair_log_id
       JOIN damage_types dmt ON dmt.id = rli.damage_type_id
       WHERE rl.review_date BETWEEN ? AND ?
       GROUP BY dmt.id, dmt.name ORDER BY count DESC`,
      [start, end]
    );
    const [byPart] = await pool.query(
      `SELECT
         COALESCE(p.name, '(no part)') as part,
         dmt.name as damage_type,
         SUM(CASE WHEN rli.action = 'repaired' THEN 1 ELSE 0 END) as repaired,
         SUM(CASE WHEN rli.action = 'replaced' THEN 1 ELSE 0 END) as replaced,
         COUNT(rli.id) as total
       FROM repair_log_items rli
       JOIN repair_logs rl ON rl.id = rli.repair_log_id
       JOIN damage_types dmt ON dmt.id = rli.damage_type_id
       LEFT JOIN parts p ON p.id = rli.part_id
       WHERE rl.review_date BETWEEN ? AND ?
       GROUP BY rli.part_id, dmt.id ORDER BY total DESC`,
      [start, end]
    );

    res.json({
      month,
      total_repairs: total_repairs || 0,
      total_items: total_items || 0,
      by_device: byDevice,
      by_damage_type: byDamage,
      by_part: byPart,
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ── Start ─────────────────────────────────────────────────────
async function startWithRetry(attempts = 10, delay = 5000) {
  for (let i = 1; i <= attempts; i++) {
    try {
      await initDB();
      app.listen(PORT, () => console.log(`LoopCare Parts API running on port ${PORT}`));
      return;
    } catch (err) {
      console.error(`DB init attempt ${i}/${attempts} failed:`, err.message);
      if (i < attempts) {
        console.log(`Retrying in ${delay / 1000}s...`);
        await new Promise(r => setTimeout(r, delay));
      } else {
        console.error('All DB init attempts failed. Exiting.');
        process.exit(1);
      }
    }
  }
}

startWithRetry();
