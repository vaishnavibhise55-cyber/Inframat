# 🗄️ InfraMat Enterprise - Database Documentation & Architecture

## Overview
The **InfraMat Enterprise Application Suite** is powered by a relational SQL database with full CRUD API integration and client SDK bridges.

---

## 📁 Database Files & Structure

| File Path | Description |
|---|---|
| [`database/inframat.db`](file:///c:/meghaproj/database/inframat.db) | **Primary SQLite 3 Database file** containing all live tables and rows. |
| [`database/db.js`](file:///c:/meghaproj/database/db.js) | **Database Connection & Query Manager** (SQLite engine, migrations, auto-seeding, helper methods). |
| [`database/schema.sql`](file:///c:/meghaproj/database/schema.sql) | **Database Table Schemas & Seeds** in standard SQL. |
| [`database.sql`](file:///c:/meghaproj/database.sql) | **Master SQL Export** for importing into MySQL, phpMyAdmin, MariaDB, or PostgreSQL. |
| [`server.js`](file:///c:/meghaproj/server.js) | **Express REST API Backend Server** exposing complete endpoints for all 12 modules. |
| [`js/db-client.js`](file:///c:/meghaproj/js/db-client.js) | **Universal Frontend Database Client Connector** that syncs all HTML portals to the live SQLite DB with transparent offline fallback. |

---

## 📊 Database Schema & Tables

### 1. `users` (User Accounts & Authentication)
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
- `full_name` (VARCHAR)
- `email` (VARCHAR UNIQUE)
- `mobile` (VARCHAR)
- `password` (VARCHAR)
- `role` ('Admin', 'Manager', 'Driver', 'User')
- `created_at` (TIMESTAMP)

### 2. `customers` (Client Companies & Builders)
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
- `name`, `mobile`, `email`, `company`, `city`, `address`, `created_at`

### 3. `suppliers` (Raw Material Vendors)
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
- `name`, `contact`, `email`, `material_supplied`, `address`, `created_at`

### 4. `materials` (Catalog of Concrete Grades & Raw Mixes)
- `id` (INTEGER PRIMARY KEY AUTOINCREMENT)
- `name` (e.g. M20 Concrete, M25 Concrete, Cement OPC 53, Khadi 10mm)
- `type` ('Raw Material', 'Finished Concrete')
- `unit` ('Ton', 'm³', 'Ltr', 'Bags')
- `price_per_unit`, `min_stock_level`

### 5. `raw_inward` (Inward Material Weighbridge Receipts)
- `id`, `date`, `material`, `material_type`, `qty`, `unit`, `supplier_name`, `supplier_contact`, `vehicle_no`, `invoice_no`

### 6. `raw_stock` (Plant Stockpiles & Silo Levels)
- `id`, `stock_key`, `material_name`, `material_type`, `quantity`, `unit`, `updated_at`

### 7. `orders` (Ready-Mix Concrete Customer Orders)
- `id`, `order_no`, `customer_id`, `customer_name`, `customer_mobile`, `material`, `grade`, `qty`, `unit`, `site_location`, `delivery_date`, `delivery_time`, `rate_per_unit`, `total_amount`, `status`, `note`

### 8. `production` (Batching Plant Mixing Records)
- `id`, `batch_no`, `date`, `material_grade`, `qty`, `unit`, `plant_id`, `cement_used`, `khadi_used`, `admixture_used`, `operator`, `status`

### 9. `finished_stock` (Ready Batch Stock)
- `id`, `material_name`, `quantity`, `unit`, `updated_at`

### 10. `vehicles` (Transit Mixers & Fleet Management)
- `id`, `number`, `model`, `type`, `driver`, `driver_contact`, `capacity`, `status`, `available`

### 11. `trips` (Delivery Transit & Proof Uploads)
- `id`, `trip_no`, `order_id`, `vehicle_number`, `driver_name`, `customer_name`, `material`, `qty`, `unit`, `site_location`, `status`, `start_time`, `completed_time`, `proof_image_url`, `notes`

### 12. `diesel_logs` (Vehicle Fuel Consumption Logs)
- `id`, `date`, `vehicle_number`, `driver_name`, `liters`, `rate_per_liter`, `amount`, `odometer_reading`, `slip_no`

### 13. `payments` (Customer Invoices & Financial Collections)
- `id`, `payment_no`, `date`, `customer_name`, `order_id`, `amount`, `mode`, `reference_no`, `status`, `notes`

---

## 🚀 How to Run the Database & Server

1. **Start the API Server & Database**:
   ```bash
   npm start
   ```
   Or:
   ```bash
   node server.js
   ```

2. **Access the Application**:
   - Master Portal: `http://localhost:3000/index.html`
   - Authentication: `http://localhost:3000/manager/manager/loginall.html`
   - Admin Console: `http://localhost:3000/user/admin.html/admin.html`
   - Manager Portal: `http://localhost:3000/manager/manager/manager.html`
   - Driver Portal: `http://localhost:3000/manager/manager/driver/driver.html`
   - Customer Portal: `http://localhost:3000/user/admin.html/user.html`

3. **Check Database Health & Statistics**:
   - `GET http://localhost:3000/api/stats`
   - `GET http://localhost:3000/api/db-health`
