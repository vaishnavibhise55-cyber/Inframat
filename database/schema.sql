-- =========================================================================
-- GB Construction (Ganesh Bhise Construction) - Enterprise Database Schema
-- Ready-Mix Concrete (RMC) & Dambar (Bitumen/Asphalt) Management Suite
-- File: database/schema.sql (SQLite & General SQL Engine)
-- =========================================================================

-- 1. USERS & AUTHENTICATION TABLE
CREATE TABLE IF NOT EXISTS users (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    full_name VARCHAR(150) NOT NULL,
    email VARCHAR(150) NOT NULL UNIQUE,
    mobile VARCHAR(20) NOT NULL,
    password VARCHAR(255) NOT NULL,
    role VARCHAR(50) NOT NULL DEFAULT 'User', -- 'Admin', 'Manager', 'Driver', 'User'
    status VARCHAR(20) DEFAULT 'Active',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 2. CUSTOMERS TABLE (Builders, Road Contractors & Site Developers)
CREATE TABLE IF NOT EXISTS customers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(150) NOT NULL,
    mobile VARCHAR(20) NOT NULL UNIQUE,
    email VARCHAR(150),
    company VARCHAR(150),
    city VARCHAR(100),
    address TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 3. SUPPLIERS TABLE (Bitumen Refineries, Cement Companies & Stone Crushers)
CREATE TABLE IF NOT EXISTS suppliers (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(150) NOT NULL,
    contact VARCHAR(20) NOT NULL,
    email VARCHAR(150),
    material_supplied VARCHAR(100),
    address TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 4. MATERIALS MASTER TABLE (RMC Grades, Bitumen/Dambar & Aggregates)
CREATE TABLE IF NOT EXISTS materials (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    name VARCHAR(100) NOT NULL UNIQUE,
    type VARCHAR(50) NOT NULL, -- 'Ready-Mix Concrete', 'Bitumen / Dambar', 'Asphalt Mix', 'Raw Material', 'Additive'
    unit VARCHAR(20) NOT NULL, -- 'Cu.M', 'MT', 'Brass', 'Ton', 'Ltr'
    price_per_unit DECIMAL(10, 2) DEFAULT 0.00,
    min_stock_level DECIMAL(10, 2) DEFAULT 0.00,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 5. RAW MATERIAL INWARD TABLE (Weighbridge Receipts for Inward Trucks/Tankers)
CREATE TABLE IF NOT EXISTS raw_inward (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date DATE NOT NULL,
    material VARCHAR(100) NOT NULL,
    material_type VARCHAR(100) NOT NULL,
    qty DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    supplier_name VARCHAR(150) NOT NULL,
    supplier_contact VARCHAR(20),
    vehicle_no VARCHAR(50),
    invoice_no VARCHAR(100),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 6. RAW STOCK INVENTORY TABLE (Silos, Tanks & Aggregate Stockpiles)
CREATE TABLE IF NOT EXISTS raw_stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    stock_key VARCHAR(150) NOT NULL UNIQUE,
    material_name VARCHAR(100) NOT NULL,
    material_type VARCHAR(100) NOT NULL,
    quantity DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    unit VARCHAR(20) NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 7. CUSTOMER ORDERS TABLE (RMC & Dambar Delivery Bookings)
CREATE TABLE IF NOT EXISTS orders (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    order_no VARCHAR(50) UNIQUE,
    customer_id INTEGER,
    customer_name VARCHAR(150) NOT NULL,
    customer_mobile VARCHAR(20) NOT NULL,
    material VARCHAR(100) NOT NULL,
    grade VARCHAR(50),
    qty DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    site_location TEXT,
    delivery_date DATE,
    delivery_time VARCHAR(50),
    rate_per_unit DECIMAL(10, 2) DEFAULT 0.00,
    total_amount DECIMAL(12, 2) DEFAULT 0.00,
    status VARCHAR(50) DEFAULT 'Pending',
    rejection_reason TEXT,
    note TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 8. PRODUCTION LOGS TABLE (Concrete Batching Plant & Asphalt Hot Mix Plant)
CREATE TABLE IF NOT EXISTS production (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    batch_no VARCHAR(50) UNIQUE,
    date DATE NOT NULL,
    material_grade VARCHAR(100) NOT NULL,
    qty DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    plant_id VARCHAR(50) DEFAULT 'RMC-Batching-Plant-01',
    cement_used DECIMAL(10, 2) DEFAULT 0.00,
    khadi_used DECIMAL(10, 2) DEFAULT 0.00,
    admixture_used DECIMAL(10, 2) DEFAULT 0.00,
    water_used DECIMAL(10, 2) DEFAULT 0.00,
    operator VARCHAR(100),
    status VARCHAR(50) DEFAULT 'Completed',
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 9. FINISHED GOODS STOCK INVENTORY TABLE
CREATE TABLE IF NOT EXISTS finished_stock (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    material_name VARCHAR(100) NOT NULL UNIQUE,
    quantity DECIMAL(10, 2) NOT NULL DEFAULT 0.00,
    unit VARCHAR(20) NOT NULL,
    updated_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 10. VEHICLES & FLEET TABLE (Transit Mixers & Bitumen/Dambar Dumpers)
CREATE TABLE IF NOT EXISTS vehicles (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    number VARCHAR(50) NOT NULL UNIQUE,
    model VARCHAR(100),
    type VARCHAR(50) DEFAULT 'Transit Mixer (RMC)',
    driver VARCHAR(100),
    driver_contact VARCHAR(20),
    capacity VARCHAR(50),
    status VARCHAR(50) DEFAULT 'Available',
    available BOOLEAN DEFAULT 1,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 11. TRIPS & SITE DELIVERIES TABLE (Transit Mixers & Road Paving Deliveries)
CREATE TABLE IF NOT EXISTS trips (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    trip_no VARCHAR(50) UNIQUE,
    order_id INTEGER,
    vehicle_number VARCHAR(50) NOT NULL,
    driver_name VARCHAR(100) NOT NULL,
    customer_name VARCHAR(150),
    material VARCHAR(100) NOT NULL,
    qty DECIMAL(10, 2) NOT NULL,
    unit VARCHAR(20) NOT NULL,
    site_location TEXT NOT NULL,
    status VARCHAR(50) DEFAULT 'Dispatched',
    start_time TIMESTAMP NULL,
    completed_time TIMESTAMP NULL,
    proof_image_url TEXT,
    slip_no VARCHAR(100),
    receiver_name VARCHAR(150),
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 12. DIESEL / FUEL LOGS TABLE
CREATE TABLE IF NOT EXISTS diesel_logs (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    date DATE NOT NULL,
    vehicle_number VARCHAR(50) NOT NULL,
    driver_name VARCHAR(100),
    liters DECIMAL(10, 2) NOT NULL,
    rate_per_liter DECIMAL(10, 2) DEFAULT 0.00,
    amount DECIMAL(10, 2) NOT NULL,
    odometer_reading DECIMAL(10, 2),
    slip_no VARCHAR(50),
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- 13. FINANCE & PAYMENTS TABLE (Billing & GST Collections)
CREATE TABLE IF NOT EXISTS payments (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    payment_no VARCHAR(50) UNIQUE,
    date DATE NOT NULL,
    customer_name VARCHAR(150) NOT NULL,
    order_id INTEGER,
    amount DECIMAL(12, 2) NOT NULL,
    mode VARCHAR(50) NOT NULL,
    reference_no VARCHAR(100),
    status VARCHAR(50) DEFAULT 'Received',
    notes TEXT,
    created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
);

-- =========================================================================
-- DEFAULT AUTHENTICATION ACCOUNTS
-- =========================================================================
INSERT OR IGNORE INTO users (id, full_name, email, mobile, password, role) VALUES
(1, 'Ganesh Bhise (Managing Director)', 'admin@inframat.com', '9876543210', 'password123', 'Admin'),
(2, 'Plant Operations Manager', 'manager@inframat.com', '9876543211', 'password123', 'Manager'),
(3, 'Logistics Senior Driver', 'driver@inframat.com', '9876543212', 'password123', 'Driver'),
(4, 'Infrastructure Contractor Client', 'user@inframat.com', '9876543213', 'password123', 'User');

