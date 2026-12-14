# 🐬 HeidiSQL Setup & Connection Guide

This guide walks you through importing the database into **HeidiSQL** and connecting it to your project.

---

## 📁 1. Master SQL File Location
The HeidiSQL-ready SQL script is located at:
👉 **[`c:\meghaproj\database.sql`](file:///c:/meghaproj/database.sql)**

---

## 🚀 2. Steps to Run in HeidiSQL

1. **Open HeidiSQL**:
   - In the Session Manager, create or select your MySQL/MariaDB connection (e.g., `127.0.0.1`, user `root`, port `3306`).
   - Click **Open**.

2. **Load the SQL Script**:
   - In HeidiSQL menu, click **File** ➡️ **Load SQL file...** (or press `Ctrl + O`).
   - Navigate to `C:\meghaproj` and select [**`database.sql`**](file:///c:/meghaproj/database.sql).

3. **Execute the Script**:
   - Click the blue **▶ Run / Execute** button (or press `F9`).
   - HeidiSQL will automatically:
     - Create the database `inframat_db`.
     - Create all 13 relational tables with proper indexes and primary keys.
     - Insert the default authentication credentials.

4. **Verify in HeidiSQL**:
   - Press `F5` in HeidiSQL to refresh the database tree on the left.
   - You will see `inframat_db` with all 13 tables:
     - `users`, `customers`, `suppliers`, `materials`, `raw_inward`, `raw_stock`, `orders`, `production`, `finished_stock`, `vehicles`, `trips`, `diesel_logs`, `payments`.

---

## ⚙️ 3. Project Connection Configuration (`.env`)

The project connects to your HeidiSQL MySQL database using the configuration in [**`.env`**](file:///c:/meghaproj/.env):

```env
DB_ENGINE=mysql
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=
DB_NAME=inframat_db
PORT=3000
```

*(If your MySQL password in HeidiSQL is different, simply update `DB_PASSWORD` in `.env`)*

---

## ⚡ 4. Start the Connected Project

Start the application server:
```powershell
npm start
```
Or:
```powershell
node server.js
```

When started, the console will confirm:
```
✅ Connected to HeidiSQL / MySQL Database: 'inframat_db' on 127.0.0.1:3306
🚀 InfraMat Enterprise API Server is RUNNING at http://localhost:3000
```
