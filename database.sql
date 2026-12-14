-- =========================================================================
-- HeidiSQL / MySQL / MariaDB Database Script
-- Project: GB Construction (Ganesh Bhise Construction) Management Suite
-- Specialization: RMC (Ready-Mix Concrete) & Dambar (Bitumen/Asphalt)
-- Target: HeidiSQL, phpMyAdmin, MySQL Workbench, MariaDB (Port 3306)
-- Database: gb_construction_db
-- =========================================================================

-- 1. Create Database if not exists
CREATE DATABASE IF NOT EXISTS `gb_construction_db` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
USE `gb_construction_db`;

-- Set SQL Modes & Foreign Key settings
SET FOREIGN_KEY_CHECKS = 0;
SET SQL_MODE = "NO_AUTO_VALUE_ON_ZERO";
SET time_zone = "+00:00";

-- -------------------------------------------------------------------------
-- Table structure for `users` (Authentication & Access Roles)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `users` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `full_name` VARCHAR(150) NOT NULL,
  `email` VARCHAR(150) NOT NULL UNIQUE,
  `mobile` VARCHAR(20) NOT NULL,
  `password` VARCHAR(255) NOT NULL,
  `role` ENUM('Admin', 'Manager', 'Driver', 'User') NOT NULL DEFAULT 'User',
  `status` VARCHAR(20) DEFAULT 'Active',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_users_email` (`email`),
  INDEX `idx_users_mobile` (`mobile`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `customers` (Builders, Road Contractors & Site Developers)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `customers` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `mobile` VARCHAR(20) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `company` VARCHAR(150) DEFAULT NULL,
  `city` VARCHAR(100) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_customers_mobile` (`mobile`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `suppliers` (Bitumen Refineries, Cement & Stone Quarries)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `suppliers` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(150) NOT NULL,
  `contact` VARCHAR(20) NOT NULL,
  `email` VARCHAR(150) DEFAULT NULL,
  `material_supplied` VARCHAR(100) DEFAULT NULL,
  `address` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `materials` (Catalog of RMC Grades, Bitumen/Dambar & Mixes)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `materials` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `name` VARCHAR(100) NOT NULL UNIQUE,
  `type` VARCHAR(50) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `price_per_unit` DECIMAL(10,2) DEFAULT 0.00,
  `min_stock_level` DECIMAL(10,2) DEFAULT 0.00,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `raw_inward` (Inward Material Weighbridge Receipts)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `raw_inward` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `date` DATE NOT NULL,
  `material` VARCHAR(100) NOT NULL,
  `material_type` VARCHAR(100) NOT NULL,
  `qty` DECIMAL(10,2) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `supplier_name` VARCHAR(150) NOT NULL,
  `supplier_contact` VARCHAR(20) DEFAULT NULL,
  `vehicle_no` VARCHAR(50) DEFAULT NULL,
  `invoice_no` VARCHAR(100) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `raw_stock` (Inventory Silos, Bitumen Tanks & Aggregate Stock)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `raw_stock` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `stock_key` VARCHAR(150) NOT NULL UNIQUE,
  `material_name` VARCHAR(100) NOT NULL,
  `material_type` VARCHAR(100) NOT NULL,
  `quantity` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `unit` VARCHAR(20) NOT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `orders` (RMC Concrete & Dambar / Asphalt Delivery Orders)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `orders` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `order_no` VARCHAR(50) DEFAULT NULL UNIQUE,
  `customer_id` INT(11) DEFAULT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `customer_mobile` VARCHAR(20) NOT NULL,
  `material` VARCHAR(100) NOT NULL,
  `grade` VARCHAR(50) DEFAULT NULL,
  `qty` DECIMAL(10,2) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `site_location` TEXT DEFAULT NULL,
  `delivery_date` DATE DEFAULT NULL,
  `delivery_time` VARCHAR(50) DEFAULT NULL,
  `rate_per_unit` DECIMAL(10,2) DEFAULT 0.00,
  `total_amount` DECIMAL(12,2) DEFAULT 0.00,
  `status` VARCHAR(50) DEFAULT 'Confirmed',
  `rejection_reason` TEXT DEFAULT NULL,
  `note` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`),
  INDEX `idx_orders_customer` (`customer_name`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `production` (Batching Plant & Asphalt Hot Mix Logs)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `production` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `batch_no` VARCHAR(50) DEFAULT NULL UNIQUE,
  `date` DATE NOT NULL,
  `material_grade` VARCHAR(100) NOT NULL,
  `qty` DECIMAL(10,2) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `plant_id` VARCHAR(50) DEFAULT 'RMC-Batching-Plant-01',
  `cement_used` DECIMAL(10,2) DEFAULT 0.00,
  `khadi_used` DECIMAL(10,2) DEFAULT 0.00,
  `admixture_used` DECIMAL(10,2) DEFAULT 0.00,
  `water_used` DECIMAL(10,2) DEFAULT 0.00,
  `operator` VARCHAR(100) DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'Completed',
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `finished_stock` (Finished Batch Inventory)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `finished_stock` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `material_name` VARCHAR(100) NOT NULL UNIQUE,
  `quantity` DECIMAL(10,2) NOT NULL DEFAULT 0.00,
  `unit` VARCHAR(20) NOT NULL,
  `updated_at` DATETIME DEFAULT CURRENT_TIMESTAMP ON UPDATE CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `vehicles` (Fleet of Transit Mixers & Bitumen Dumpers)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `vehicles` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `number` VARCHAR(50) NOT NULL UNIQUE,
  `model` VARCHAR(100) DEFAULT NULL,
  `type` VARCHAR(50) DEFAULT 'Transit Mixer (RMC)',
  `driver` VARCHAR(100) DEFAULT NULL,
  `driver_contact` VARCHAR(20) DEFAULT NULL,
  `capacity` VARCHAR(50) DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'Available',
  `available` TINYINT(1) DEFAULT 1,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `trips` (Logistics Dispatches to Sites)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `trips` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `trip_no` VARCHAR(50) DEFAULT NULL UNIQUE,
  `order_id` INT(11) DEFAULT NULL,
  `vehicle_number` VARCHAR(50) NOT NULL,
  `driver_name` VARCHAR(100) NOT NULL,
  `customer_name` VARCHAR(150) DEFAULT NULL,
  `material` VARCHAR(100) NOT NULL,
  `qty` DECIMAL(10,2) NOT NULL,
  `unit` VARCHAR(20) NOT NULL,
  `site_location` TEXT NOT NULL,
  `status` VARCHAR(50) DEFAULT 'Dispatched',
  `start_time` DATETIME DEFAULT CURRENT_TIMESTAMP,
  `completed_time` DATETIME DEFAULT NULL,
  `proof_image_url` TEXT DEFAULT NULL,
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `diesel_logs` (Fuel Consumptions)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `diesel_logs` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `date` DATE NOT NULL,
  `vehicle_number` VARCHAR(50) NOT NULL,
  `driver_name` VARCHAR(100) DEFAULT NULL,
  `liters` DECIMAL(10,2) NOT NULL,
  `rate_per_liter` DECIMAL(10,2) DEFAULT 0.00,
  `amount` DECIMAL(10,2) NOT NULL,
  `odometer_reading` DECIMAL(10,2) DEFAULT NULL,
  `slip_no` VARCHAR(50) DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

-- -------------------------------------------------------------------------
-- Table structure for `payments` (Billing & Financial Accounting)
-- -------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS `payments` (
  `id` INT(11) NOT NULL AUTO_INCREMENT,
  `payment_no` VARCHAR(50) DEFAULT NULL UNIQUE,
  `date` DATE NOT NULL,
  `customer_name` VARCHAR(150) NOT NULL,
  `order_id` INT(11) DEFAULT NULL,
  `amount` DECIMAL(12,2) NOT NULL,
  `mode` VARCHAR(50) NOT NULL,
  `reference_no` VARCHAR(100) DEFAULT NULL,
  `status` VARCHAR(50) DEFAULT 'Received',
  `notes` TEXT DEFAULT NULL,
  `created_at` DATETIME DEFAULT CURRENT_TIMESTAMP,
  PRIMARY KEY (`id`)
) ENGINE=InnoDB DEFAULT CHARSET=utf8mb4 COLLATE=utf8mb4_unicode_ci;

SET FOREIGN_KEY_CHECKS = 1;
