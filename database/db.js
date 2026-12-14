/**
 * =========================================================================
 * GB Construction (Ganesh Bhise Construction) Database Connector
 * Supports: HeidiSQL (MySQL / MariaDB) & Local SQLite with Auto-Failover
 * Specialization: RMC (Ready-Mix Concrete) & Dambar (Bitumen/Asphalt) Operations
 * File: database/db.js
 * =========================================================================
 */

require('dotenv').config();
const path = require('path');
const fs = require('fs');
const sqlite3 = require('sqlite3').verbose();
const mysql = require('mysql2/promise');

let currentEngine = 'sqlite'; // 'mysql' or 'sqlite'
let mysqlPool = null;
let sqliteDb = null;

// Ensure database directory exists
const dbDir = path.resolve(__dirname);
if (!fs.existsSync(dbDir)) {
    fs.mkdirSync(dbDir, { recursive: true });
}
const sqliteDbPath = path.join(dbDir, 'gb_construction.db');

// SQL Dialect Adaptor (handles SQLite vs MySQL syntax differences)
function adaptSql(sql, engine) {
    if (!sql || typeof sql !== 'string') return sql;
    if (engine === 'mysql') {
        return sql.replace(/INSERT\s+OR\s+IGNORE\s+INTO/gi, 'INSERT IGNORE INTO');
    } else {
        return sql.replace(/INSERT\s+IGNORE\s+INTO/gi, 'INSERT OR IGNORE INTO');
    }
}

// Initialize SQLite database
function initSqlite() {
    return new Promise((resolve) => {
        sqliteDb = new sqlite3.Database(sqliteDbPath, async (err) => {
            if (err) {
                console.error('❌ Failed to connect to SQLite Database:', err.message);
                resolve(false);
            } else {
                console.log('✅ SQLite Database Connected at:', sqliteDbPath);
                sqliteDb.run('PRAGMA foreign_keys = ON;', async () => {
                    await initDatabaseSchema('sqlite');
                    resolve(true);
                });
            }
        });
    });
}

// Initialize MySQL / HeidiSQL connection with Auto-Database Creation
async function initMySQL() {
    const enginePref = (process.env.DB_ENGINE || 'mysql').toLowerCase();
    if (enginePref === 'sqlite') {
        console.log('⚡ DB_ENGINE is explicitly set to SQLite in .env');
        currentEngine = 'sqlite';
        return false;
    }

    const dbHost = process.env.DB_HOST || '127.0.0.1';
    const dbPort = parseInt(process.env.DB_PORT) || 3306;
    const dbUser = process.env.DB_USER || 'root';
    const dbPass = process.env.DB_PASSWORD || 'root';
    const dbName = process.env.DB_NAME || 'gb_construction_db';

    try {
        // Step 1: Connect to server without database and ensure DB exists
        const rootConn = await mysql.createConnection({
            host: dbHost,
            port: dbPort,
            user: dbUser,
            password: dbPass,
            connectTimeout: 3000
        });
        await rootConn.query(`CREATE DATABASE IF NOT EXISTS \`${dbName}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;`);
        await rootConn.end();

        // Step 2: Create connection pool for the database
        const pool = mysql.createPool({
            host: dbHost,
            port: dbPort,
            user: dbUser,
            password: dbPass,
            database: dbName,
            waitForConnections: true,
            connectionLimit: 10,
            queueLimit: 0,
            connectTimeout: 3000
        });

        // Test connection
        const connection = await pool.getConnection();
        connection.release();
        mysqlPool = pool;
        currentEngine = 'mysql';
        console.log(`\n✅ Connected to HeidiSQL / MySQL Database: '${dbName}' on ${dbHost}:${dbPort}`);
        
        await initDatabaseSchema('mysql');
        return true;
    } catch (err) {
        console.warn(`\n⚠️ MySQL (HeidiSQL) connection not available on port ${dbPort} (${err.message}).`);
        console.log(`⚡ Seamlessly running with Local SQLite Database (${sqliteDbPath})`);
        currentEngine = 'sqlite';
        return false;
    }
}

// Initialize Tables & Schemas
async function initDatabaseSchema(engine) {
    try {
        if (engine === 'sqlite' && sqliteDb) {
            const schemaPath = path.join(__dirname, 'schema.sql');
            if (fs.existsSync(schemaPath)) {
                const schemaSql = fs.readFileSync(schemaPath, 'utf8');
                await exec(schemaSql);
                // Safe column migrations
                try {
                    const columns = await new Promise(res => sqliteDb.all('PRAGMA table_info(trips);', (err, rows) => res(rows || [])));
                    const colNames = (columns || []).map(c => c.name);
                    if (!colNames.includes('slip_no')) {
                        await run('ALTER TABLE trips ADD COLUMN slip_no VARCHAR(100);');
                    }
                    if (!colNames.includes('receiver_name')) {
                        await run('ALTER TABLE trips ADD COLUMN receiver_name VARCHAR(150);');
                    }
                } catch (e) {}
                try {
                    const orderCols = await new Promise(res => sqliteDb.all('PRAGMA table_info(orders);', (err, rows) => res(rows || [])));
                    const orderColNames = (orderCols || []).map(c => c.name);
                    if (!orderColNames.includes('rejection_reason')) {
                        await run('ALTER TABLE orders ADD COLUMN rejection_reason TEXT;');
                    }
                } catch (e) {}
                await seedGbConstructionDefaults();
                console.log('📦 SQLite Tables & GB Construction Catalogs Initialized.');
            }
        } else if (engine === 'mysql' && mysqlPool) {
            const masterSqlPath = path.resolve(__dirname, '..', 'database.sql');
            if (fs.existsSync(masterSqlPath)) {
                const schemaSql = fs.readFileSync(masterSqlPath, 'utf8');
                const statements = schemaSql.split(/;\s*$/m).filter(s => s.trim().length > 0);
                for (const stmt of statements) {
                    try {
                        await mysqlPool.query(stmt);
                    } catch (e) {
                        // ignore drop/use errors during batch execution
                    }
                }
                try { await mysqlPool.query('ALTER TABLE `trips` ADD COLUMN `slip_no` VARCHAR(100) NULL AFTER `proof_image_url`;'); } catch (e) {}
                try { await mysqlPool.query('ALTER TABLE `trips` ADD COLUMN `receiver_name` VARCHAR(150) NULL AFTER `slip_no`;'); } catch (e) {}
                try {
                    const [cols] = await mysqlPool.query("SHOW COLUMNS FROM `orders` LIKE 'rejection_reason'");
                    if (!cols || cols.length === 0) {
                        await mysqlPool.query('ALTER TABLE `orders` ADD COLUMN `rejection_reason` TEXT NULL AFTER `status`;');
                    }
                } catch (e) {}
                await seedGbConstructionDefaults();
                console.log('📦 MySQL / HeidiSQL Tables & GB Construction Catalogs Initialized.');
            }
        }
    } catch (error) {
        console.error('❌ Error initializing database schema:', error.message);
    }
}

// Seed Default Materials, Vehicles, & Users for Ganesh Bhise Construction
async function seedGbConstructionDefaults() {
    try {
        // 1. Core Authentication Users
        const defaultUsers = [
            [1, 'Ganesh Bhise (Managing Director)', 'admin@inframat.com', '9876543210', 'password123', 'Admin'],
            [2, 'Plant Operations Manager', 'manager@inframat.com', '9876543211', 'password123', 'Manager'],
            [3, 'Logistics Senior Driver', 'driver@inframat.com', '9876543212', 'password123', 'Driver'],
            [4, 'Infrastructure Contractor Client', 'user@inframat.com', '9876543213', 'password123', 'User']
        ];

        for (const u of defaultUsers) {
            await run(
                'INSERT OR IGNORE INTO users (id, full_name, email, mobile, password, role) VALUES (?, ?, ?, ?, ?, ?)',
                u
            );
        }

        // 2. GB Construction Materials Catalog (RMC Concrete & Dambar / Bitumen)
        const defaultMaterials = [
            // RMC (Ready-Mix Concrete)
            ['M20 Grade RMC', 'Ready-Mix Concrete', 'Cu.M', 3800.00, 50.00],
            ['M25 Grade RMC', 'Ready-Mix Concrete', 'Cu.M', 4200.00, 50.00],
            ['M30 Grade RMC', 'Ready-Mix Concrete', 'Cu.M', 4600.00, 40.00],
            ['M35 High-Strength RMC', 'Ready-Mix Concrete', 'Cu.M', 5100.00, 30.00],
            ['M40 Heavy Infrastructure RMC', 'Ready-Mix Concrete', 'Cu.M', 5600.00, 25.00],
            
            // Dambar (Bitumen / Asphalt Products for Roads)
            ['Bitumen VG-30 (Paving Grade Dambar)', 'Bitumen / Dambar', 'MT', 48500.00, 20.00],
            ['Bitumen VG-10 (Spraying Grade Dambar)', 'Bitumen / Dambar', 'MT', 47200.00, 15.00],
            ['Bitumen VG-40 (Heavy Highway Dambar)', 'Bitumen / Dambar', 'MT', 51000.00, 15.00],
            ['Bituminous Concrete (BC Hot Mix)', 'Asphalt Mix', 'MT', 5400.00, 30.00],
            ['Dense Bituminous Macadam (DBM)', 'Asphalt Mix', 'MT', 4900.00, 30.00],

            // Raw Aggregates & Raw Materials
            ['Khadi 10mm (Crushed Aggregate)', 'Raw Material', 'Brass', 3200.00, 100.00],
            ['Khadi 20mm (Crushed Aggregate)', 'Raw Material', 'Brass', 3100.00, 100.00],
            ['Crush Sand (VSI Manufactured Sand)', 'Raw Material', 'Brass', 2800.00, 80.00],
            ['River Sand (Screened Natural Sand)', 'Raw Material', 'Brass', 5200.00, 50.00],
            ['OPC 53 Grade Cement', 'Raw Material', 'Ton', 6800.00, 40.00],
            ['PPC Flyash Cement', 'Raw Material', 'Ton', 6200.00, 40.00],
            ['Superplasticizer Admixture', 'Additive', 'Ltr', 85.00, 500.00]
        ];

        for (const m of defaultMaterials) {
            await run(
                'INSERT OR IGNORE INTO materials (name, type, unit, price_per_unit, min_stock_level) VALUES (?, ?, ?, ?, ?)',
                m
            );
        }

        // 3. GB Construction Fleet Vehicles
        const defaultVehicles = [
            ['MH-12-GB-1001', 'Tata Prima 2830.TK', 'Transit Mixer (RMC)', 'Fleet Driver', '9876543212', '7.0 Cu.M', 'Available', 1],
            ['MH-12-GB-1002', 'Ashok Leyland 2820', 'Transit Mixer (RMC)', 'Suresh Patil', '9876543214', '7.0 Cu.M', 'Available', 1],
            ['MH-12-GB-1003', 'BharatBenz 2828C', 'Transit Mixer (RMC)', 'Vijay Shinde', '9876543215', '8.0 Cu.M', 'Available', 1],
            ['MH-12-GB-2001', 'Tata Signa 2823 Bitumen Tanker', 'Bitumen/Dambar Tanker', 'Santosh Pawar', '9876543216', '16 MT', 'Available', 1],
            ['MH-12-GB-2002', 'Ashok Leyland Dumper (Hot Mix)', 'Asphalt/Dambar Dumper', 'Manoj Gaikwad', '9876543217', '18 MT', 'Available', 1]
        ];

        for (const v of defaultVehicles) {
            await run(
                'INSERT OR IGNORE INTO vehicles (number, model, type, driver, driver_contact, capacity, status, available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
                v
            );
        }

        // 4. GB Construction Trusted Suppliers
        const defaultSuppliers = [
            ['UltraTech Cement Bulk Depot', '9822100111', 'cement@ultratech.com', 'Cement & Clinker', 'MIDC Industrial Sector, Pune'],
            ['HPCL Mumbai Refinery (Bitumen Division)', '9822100222', 'bitumen@hpcl.co.in', 'Bitumen VG-10/VG-30/VG-40', 'Chembur Refinery, Mumbai'],
            ['Sahyadri Stone Crusher & Khadi Works', '9822100333', 'sahyadri@crusher.com', 'Khadi 10mm/20mm & VSI Sand', 'Quarry Zone, Patan/Satara'],
            ['Fosroc Chemicals India (Admixtures)', '9822100444', 'fosroc@admixtures.in', 'Chemical Admixtures & Polymers', 'Bhosari Industrial Estate']
        ];

        for (const s of defaultSuppliers) {
            await run(
                'INSERT OR IGNORE INTO suppliers (name, contact, email, material_supplied, address) VALUES (?, ?, ?, ?, ?)',
                s
            );
        }

        // 5. Initial Plant Finished Goods Stock (RMC Concrete & Bitumen / Dambar)
        const defaultFinishedStock = [
            ['M20 Grade RMC', 40.0, 'Cu.M'],
            ['M25 Grade RMC', 50.0, 'Cu.M'],
            ['M30 Grade RMC', 35.0, 'Cu.M'],
            ['M35 High-Strength RMC', 25.0, 'Cu.M'],
            ['Bitumen VG-30 (Paving Grade Dambar)', 30.0, 'MT'],
            ['Bitumen VG-10 (Spraying Grade Dambar)', 20.0, 'MT'],
            ['Bituminous Concrete (BC Hot Mix)', 45.0, 'MT'],
            ['Dense Bituminous Macadam (DBM)', 35.0, 'MT'],
            ['Khadi 20mm (Crushed Aggregate)', 80.0, 'Brass'],
            ['Crush Sand (VSI Manufactured Sand)', 90.0, 'Brass']
        ];

        for (const fs of defaultFinishedStock) {
            await run(
                'INSERT OR IGNORE INTO finished_stock (material_name, quantity, unit) VALUES (?, ?, ?)',
                fs
            );
        }

        // 6. Initial Raw Stock (Silos, Tanks, and Stockpiles)
        const defaultRawStock = [
            ['OPC 53 Grade Cement - Silo 01', 'OPC 53 Grade Cement', 'Raw Material', 80.0, 'Ton'],
            ['PPC Flyash Cement - Silo 02', 'PPC Flyash Cement', 'Raw Material', 60.0, 'Ton'],
            ['Bitumen VG-30 - Heated Storage Tank 01', 'Bitumen VG-30', 'Bitumen / Dambar', 35.0, 'MT'],
            ['Bitumen VG-10 - Heated Storage Tank 02', 'Bitumen VG-10', 'Bitumen / Dambar', 25.0, 'MT'],
            ['Khadi 10mm - Aggregate Stockpile Bin 1', 'Khadi 10mm', 'Raw Material', 120.0, 'Brass'],
            ['Khadi 20mm - Aggregate Stockpile Bin 2', 'Khadi 20mm', 'Raw Material', 140.0, 'Brass'],
            ['Crush Sand (VSI) - Sand Bunker 01', 'Crush Sand', 'Raw Material', 100.0, 'Brass'],
            ['Superplasticizer Admixture - Chemical Tank', 'Superplasticizer Admixture', 'Additive', 500.0, 'Ltr']
        ];

        for (const rs of defaultRawStock) {
            await run(
                'INSERT OR IGNORE INTO raw_stock (stock_key, material_name, material_type, quantity, unit) VALUES (?, ?, ?, ?, ?)',
                rs
            );
        }

    } catch (e) {
        // Quiet seed completion
    }
}

// Auto Initialize on startup (serialized so initDatabase() awaits completion without racing)
const autoInitPromise = (async function autoInit() {
    await initSqlite();
    await initMySQL();
})();

/**
 * Run a SQL query that returns all matching rows (SELECT)
 */
async function query(sql, params = []) {
    const adapted = adaptSql(sql, currentEngine);
    if (currentEngine === 'mysql' && mysqlPool) {
        try {
            const [rows] = await mysqlPool.query(adapted, params);
            return rows || [];
        } catch (err) {
            console.error(`[MySQL Query Error] SQL: ${adapted}`, err.message);
            throw err;
        }
    } else {
        return new Promise((resolve, reject) => {
            if (!sqliteDb) return resolve([]);
            sqliteDb.all(adapted, params, (err, rows) => {
                if (err) {
                    console.error(`[SQLite Query Error] SQL: ${adapted}`, err.message);
                    reject(err);
                } else {
                    resolve(rows || []);
                }
            });
        });
    }
}

/**
 * Run a SQL query that returns a single row (SELECT ... LIMIT 1)
 */
async function get(sql, params = []) {
    const adapted = adaptSql(sql, currentEngine);
    if (currentEngine === 'mysql' && mysqlPool) {
        try {
            const [rows] = await mysqlPool.query(adapted, params);
            return rows && rows.length ? rows[0] : null;
        } catch (err) {
            console.error(`[MySQL Get Error] SQL: ${adapted}`, err.message);
            throw err;
        }
    } else {
        return new Promise((resolve, reject) => {
            if (!sqliteDb) return resolve(null);
            sqliteDb.get(adapted, params, (err, row) => {
                if (err) {
                    console.error(`[SQLite Get Error] SQL: ${adapted}`, err.message);
                    reject(err);
                } else {
                    resolve(row || null);
                }
            });
        });
    }
}

/**
 * Run an INSERT, UPDATE, or DELETE statement
 */
async function run(sql, params = []) {
    const adapted = adaptSql(sql, currentEngine);
    if (currentEngine === 'mysql' && mysqlPool) {
        try {
            const [result] = await mysqlPool.query(adapted, params);
            return { lastID: result.insertId, changes: result.affectedRows };
        } catch (err) {
            console.error(`[MySQL Run Error] SQL: ${adapted}`, err.message);
            throw err;
        }
    } else {
        return new Promise((resolve, reject) => {
            if (!sqliteDb) return reject(new Error('SQLite database not initialized'));
            sqliteDb.run(adapted, params, function (err) {
                if (err) {
                    console.error(`[SQLite Run Error] SQL: ${adapted}`, err.message);
                    reject(err);
                } else {
                    resolve({ lastID: this.lastID, changes: this.changes });
                }
            });
        });
    }
}

/**
 * Run multiple raw SQL statements
 */
async function exec(sql) {
    if (currentEngine === 'mysql' && mysqlPool) {
        return await mysqlPool.query(sql);
    } else {
        return new Promise((resolve, reject) => {
            if (!sqliteDb) return resolve();
            sqliteDb.exec(sql, (err) => {
                if (err) reject(err);
                else resolve();
            });
        });
    }
}

/**
 * Initialize Database Tables explicitly
 */
async function initDatabase() {
    await autoInitPromise;
}

/**
 * Clear all sample/demo data from tables
 */
async function clearAllSampleData() {
    try {
        await run('DELETE FROM customers');
        await run('DELETE FROM suppliers');
        await run('DELETE FROM materials');
        await run('DELETE FROM raw_inward');
        await run('DELETE FROM raw_stock');
        await run('DELETE FROM orders');
        await run('DELETE FROM production');
        await run('DELETE FROM finished_stock');
        await run('DELETE FROM vehicles');
        await run('DELETE FROM trips');
        await run('DELETE FROM diesel_logs');
        await run('DELETE FROM payments');
    } catch (err) {
        // quiet cleanup
    }
}

/**
 * Get quick counts and summary stats for dashboards
 */
async function getSystemStats() {
    try {
        const usersCount = (await get('SELECT COUNT(*) as count FROM users'))?.count || 0;
        const customersCount = (await get('SELECT COUNT(*) as count FROM customers'))?.count || 0;
        const ordersCount = (await get('SELECT COUNT(*) as count FROM orders'))?.count || 0;
        const vehiclesCount = (await get('SELECT COUNT(*) as count FROM vehicles'))?.count || 0;
        const tripsCount = (await get('SELECT COUNT(*) as count FROM trips'))?.count || 0;
        const materialsCount = (await get('SELECT COUNT(*) as count FROM materials'))?.count || 0;
        const paymentsSum = (await get('SELECT COALESCE(SUM(amount), 0) as total FROM payments'))?.total || 0;
        const rawStockCount = (await get('SELECT COUNT(*) as count FROM raw_stock'))?.count || 0;

        return {
            company: 'GB Construction (Ganesh Bhise Construction)',
            specialization: 'RMC (Ready-Mix Concrete) & Dambar (Bitumen/Asphalt)',
            users: usersCount,
            customers: customersCount,
            orders: ordersCount,
            vehicles: vehiclesCount,
            trips: tripsCount,
            materials: materialsCount,
            rawStockItems: rawStockCount,
            totalRevenue: paymentsSum,
            activeEngine: currentEngine === 'mysql' ? 'HeidiSQL (MySQL/MariaDB)' : 'SQLite 3 (gb_construction.db)',
            status: 'Connected & Healthy',
            timestamp: new Date().toISOString()
        };
    } catch (err) {
        return { status: 'Error', error: err.message, activeEngine: currentEngine };
    }
}

module.exports = {
    query,
    get,
    run,
    exec,
    initDatabase,
    clearAllSampleData,
    getSystemStats,
    getEngine: () => currentEngine,
    dbPath: sqliteDbPath,
    sqliteDbPath
};
