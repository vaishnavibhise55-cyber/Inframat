/**
 * =========================================================================
 * InfraMat Enterprise Management System - Backend Server & REST API
 * File: server.js
 * =========================================================================
 */

const path = require('path');
const fs = require('fs');
const dotenv = require('dotenv');
const envPath = path.join(__dirname, '.env');
dotenv.config({ path: envPath });
const express = require('express');
const cors = require('cors');
const crypto = require('crypto');
const nodemailer = require('nodemailer');
const db = require('./database/db');

const app = express();
const PORT = process.env.PORT || 3000;

// In-Memory OTP Store: identifier -> { otp, expiresAt, userId, user, targetEmail, verified, resetToken, attempts }
const activeOtpStore = new Map();

// Helper: Mask Email for privacy
function maskEmail(email) {
    if (!email) return 'N/A';
    const [name, domain] = email.split('@');
    if (!domain) return email;
    const masked = name.length > 2 ? `${name.slice(0, 2)}****` : `${name}****`;
    return `${masked}@${domain}`;
}

// Helper: Validate email format
function isValidEmail(email) {
    return typeof email === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}

// Helper: Read Gmail SMTP configuration from environment (and live .env updates)
function getGmailConfig() {
    let fileEnv = {};
    try {
        if (fs.existsSync(envPath)) {
            fileEnv = dotenv.parse(fs.readFileSync(envPath, 'utf8'));
        }
    } catch (e) {}
    const gmailUser = (fileEnv.GMAIL_USER || process.env.GMAIL_USER || fileEnv.SMTP_USER || process.env.SMTP_USER || '').trim();
    const rawPass = (fileEnv.GMAIL_PASS || process.env.GMAIL_PASS || fileEnv.SMTP_PASS || process.env.SMTP_PASS || '').trim();
    const gmailPass = rawPass.replace(/\s+/g, ''); // Clean spaces from 16-char Google App Password
    return { gmailUser, gmailPass };
}

// Helper: Create configured Nodemailer Gmail SMTP transporter
function createGmailTransporter(gmailUser, gmailPass) {
    return nodemailer.createTransport({
        service: 'gmail',
        host: 'smtp.gmail.com',
        port: 465,
        secure: true,
        connectionTimeout: 10000,
        greetingTimeout: 10000,
        socketTimeout: 15000,
        auth: {
            user: gmailUser,
            pass: gmailPass
        }
    });
}

// Helper: Send OTP exclusively via Gmail SMTP (Nodemailer)
async function sendEmailOtp(user, otp, recipientEmailOverride = null) {
    const { gmailUser, gmailPass } = getGmailConfig();

    let targetEmail = (recipientEmailOverride || (user && user.email) || '').trim().toLowerCase();
    let redirectedFromDemo = false;

    // For internal demo/placeholder accounts (@inframat.com / @gbconstruction.local), route to configured GMAIL_USER
    if (targetEmail && (targetEmail.endsWith('@inframat.com') || targetEmail.endsWith('@gbconstruction.local')) && gmailUser) {
        targetEmail = gmailUser.toLowerCase();
        redirectedFromDemo = true;
    }

    if (!isValidEmail(targetEmail)) {
        return {
            emailSent: false,
            configured: Boolean(gmailUser && gmailPass),
            errorCode: 'INVALID_EMAIL',
            errorDetail: 'A valid Gmail or email address is required to receive the OTP.'
        };
    }

    if (!gmailUser || !gmailPass) {
        return {
            emailSent: false,
            configured: false,
            targetEmail,
            emailMasked: maskEmail(targetEmail),
            errorCode: 'SMTP_NOT_CONFIGURED',
            errorDetail: 'Gmail SMTP credentials are incomplete. Please set GMAIL_USER and your 16-character Google App Password (GMAIL_PASS) in .env.'
        };
    }

    try {
        const transporter = createGmailTransporter(gmailUser, gmailPass);

        const recipientName = (user && user.full_name) || 'User';

        const info = await transporter.sendMail({
            from: `"GB Construction Security" <${gmailUser}>`,
            to: targetEmail,
            subject: `GB Construction - Password Reset OTP: ${otp}`,
            text: `Namaskar ${recipientName},\n\nYour GB Construction Password Reset OTP is: ${otp}\nThis OTP is valid for 10 minutes. Do not share it with anyone.\n\n- GB Construction Security`,
            html: `
                <div style="font-family: 'Segoe UI', Tahoma, Geneva, Verdana, sans-serif; max-width: 540px; margin: auto; padding: 32px 28px; border: 1px solid #e2e8f0; border-radius: 20px; background-color: #ffffff; color: #1e293b; box-shadow: 0 4px 12px rgba(0,0,0,0.05);">
                    <div style="text-align: center; margin-bottom: 24px;">
                        <div style="display: inline-block; background: #2563eb; color: #ffffff; width: 44px; height: 44px; line-height: 44px; border-radius: 12px; font-weight: 900; font-size: 20px; margin-bottom: 8px;">GB</div>
                        <h2 style="color: #1e293b; margin: 0; font-size: 22px; font-weight: 800; letter-spacing: -0.5px;">GB Construction</h2>
                        <p style="color: #d97706; font-size: 12px; font-weight: 700; margin: 4px 0 0; text-transform: uppercase; letter-spacing: 1.2px;">Ganesh Bhise Construction • Security Portal</p>
                    </div>
                    <p style="font-size: 15px; margin-bottom: 12px; color: #334155;">Namaskar <strong>${recipientName}</strong>,</p>
                    <p style="font-size: 14px; color: #64748b; line-height: 1.6; margin-bottom: 24px;">
                        We received a request to verify your identity and reset your password for the <strong>GB Construction Portal</strong>. Use the following One-Time Password (OTP) to continue:
                    </p>
                    <div style="text-align: center; margin: 28px 0;">
                        <span style="display: inline-block; font-size: 38px; font-weight: 900; letter-spacing: 10px; color: #1d4ed8; background: #eff6ff; padding: 16px 32px; border-radius: 16px; border: 2px dashed #3b82f6; font-family: monospace;">${otp}</span>
                    </div>
                    <p style="font-size: 13px; color: #64748b; text-align: center; margin-bottom: 24px;">
                        This OTP is <strong>valid for 10 minutes</strong>. Do not share this code with anyone.<br/>
                        <span style="font-size: 11px; color: #94a3b8;">(Security Notice: GB Construction automated email verification)</span>
                    </p>
                    <hr style="border: none; border-top: 1px solid #f1f5f9; margin: 24px 0;" />
                    <div style="text-align: center; font-size: 11px; color: #94a3b8; line-height: 1.5;">
                        GB Construction • Ready-Mix Concrete (RMC) &amp; Dambar Infrastructure<br/>
                        Automated live security verification system.
                    </div>
                </div>
            `
        });

        console.log(`✅ [Gmail OTP Sent] OTP dispatched to ${targetEmail} (Message ID: ${info.messageId})`);
        return {
            emailSent: true,
            configured: true,
            targetEmail,
            emailMasked: maskEmail(targetEmail),
            redirectedFromDemo,
            messageId: info.messageId
        };
    } catch (mailErr) {
        console.error(`❌ [Gmail OTP Error] Failed to send to ${targetEmail}: ${mailErr.message}`);
        return {
            emailSent: false,
            configured: true,
            targetEmail,
            emailMasked: maskEmail(targetEmail),
            errorCode: 'SMTP_SEND_FAILED',
            errorDetail: mailErr.message
        };
    }
}

// Middlewares
app.use(cors());
app.use(express.json({ limit: '15mb' }));
app.use(express.urlencoded({ extended: true, limit: '15mb' }));

// =========================================================================
// CLEAN ROUTING & PORTAL ALIASES
// =========================================================================

// 1. Landing Page
app.get(['/', '/home', '/index.html'], (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// 2. Admin Portal Aliases
app.get([
    '/admin',
    '/admin.html',
    '/user/admin',
    '/user/admin.html',
    '/user/admin.html/admin.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'user', 'admin.html', 'admin.html'));
});

// 3. Customer / User Portal Aliases
app.get([
    '/user',
    '/user.html',
    '/customer',
    '/customer.html',
    '/user/admin.html/user.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'user', 'admin.html', 'user.html'));
});

// 4. Plant Manager Portal Aliases
app.get([
    '/manager',
    '/manager.html',
    '/manager/manager',
    '/manager/manager/manager.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'manager', 'manager', 'manager.html'));
});

// 5. Logistics Driver Portal Aliases
app.get([
    '/driver',
    '/driver.html',
    '/manager/driver',
    '/manager/manager/driver',
    '/manager/manager/driver/driver.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'manager', 'manager', 'driver', 'driver.html'));
});

// 6. Dedicated Separate Login Portals for Each Module
// A. Admin Login
app.get([
    '/login/admin',
    '/admin/login',
    '/admin-login',
    '/admin-login.html',
    '/login-admin.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'login-admin.html'));
});

// B. Manager Login
app.get([
    '/login/manager',
    '/manager/login',
    '/manager-login',
    '/manager-login.html',
    '/login-manager.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'login-manager.html'));
});

// C. Driver Login
app.get([
    '/login/driver',
    '/driver/login',
    '/driver-login',
    '/driver-login.html',
    '/login-driver.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'login-driver.html'));
});

// D. User / Customer Login
app.get([
    '/login/user',
    '/login/customer',
    '/user/login',
    '/customer/login',
    '/user-login',
    '/login-user.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'login-user.html'));
});

// General Login fallback (defaults to customer portal or universal hub)
app.get([
    '/login',
    '/login.html',
    '/auth',
    '/manager/manager/login.html',
    '/manager/manager/loginall.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'login-user.html'));
});

// 7. Dedicated Forgot Password & Mobile OTP Portal Aliases
app.get([
    '/forgot',
    '/forgot.html',
    '/forgot-password',
    '/forgot_password',
    '/forgot_password.html',
    '/manager/manager/forgot_password.html'
], (req, res) => {
    res.sendFile(path.join(__dirname, 'manager', 'manager', 'forgot_password.html'));
});

// 8. Logout Redirect
app.get('/logout', (req, res) => {
    res.redirect('/');
});

// Serve all static assets and files from workspace root
app.use(express.static(path.resolve(__dirname)));

// =========================================================================
// REAL-TIME SERVER-SENT EVENTS (SSE) BROADCAST ENGINE
// =========================================================================
const sseClients = new Set();

function broadcastRealtime(eventType, payload = {}) {
    const message = `event: ${eventType}\ndata: ${JSON.stringify({ ...payload, timestamp: Date.now() })}\n\n`;
    for (const client of sseClients) {
        try {
            client.write(message);
        } catch (err) {
            sseClients.delete(client);
        }
    }
}

// SSE Event Stream for Live Portals (Customer, Manager, Driver, Admin)
app.get('/api/realtime/events', (req, res) => {
    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache, no-transform');
    res.setHeader('Connection', 'keep-alive');
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (res.flushHeaders) res.flushHeaders();

    // Initial handshake
    res.write(`event: connected\ndata: ${JSON.stringify({ message: 'GB Construction Real-Time Event Stream Connected', timestamp: Date.now() })}\n\n`);

    sseClients.add(res);

    // Keep-alive heartbeat every 20s
    const keepAliveTimer = setInterval(() => {
        try {
            res.write(': keepalive\n\n');
        } catch (e) {
            clearInterval(keepAliveTimer);
            sseClients.delete(res);
        }
    }, 20000);

    req.on('close', () => {
        clearInterval(keepAliveTimer);
        sseClients.delete(res);
    });
});

// Broadcast test endpoint
app.post('/api/realtime/broadcast', (req, res) => {
    const { event, data } = req.body;
    broadcastRealtime(event || 'notification', data || {});
    res.json({ success: true, clientCount: sseClients.size });
});

// =========================================================================
// API ROUTES
// =========================================================================

// 1. Database Health & System Stats
app.get('/api/ping', (req, res) => {
    res.json({ success: true, message: 'pong', timestamp: new Date().toISOString() });
});

app.get('/api/stats', async (req, res) => {
    try {
        const stats = await db.getSystemStats();
        res.json({ success: true, ...stats });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/db-health', async (req, res) => {
    try {
        const stats = await db.getSystemStats();
        res.json({
            success: true,
            message: 'InfraMat Database Server is running normally',
            engine: db.getEngine(),
            database: stats.activeEngine || 'Connected & Healthy',
            timestamp: new Date().toISOString()
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 2. Authentication Routes
app.post('/api/auth/login', async (req, res) => {
    try {
        const { identifier, password } = req.body;
        if (!identifier || !password) {
            return res.status(400).json({ success: false, error: 'Identifier and password are required' });
        }

        const user = await db.get(
            'SELECT * FROM users WHERE LOWER(email) = LOWER(?) OR mobile = ?',
            [identifier.trim(), identifier.trim()]
        );

        if (!user) {
            return res.status(404).json({ success: false, error: 'Account not found with this email or mobile' });
        }

        if (user.password !== password) {
            return res.status(401).json({ success: false, error: 'Incorrect password' });
        }

        const safeUser = { ...user };
        delete safeUser.password;

        res.json({
            success: true,
            message: `Welcome back, ${user.full_name}!`,
            user: safeUser
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/auth/register', async (req, res) => {
    try {
        const { full_name, email, mobile, password, role } = req.body;
        if (!full_name || !email || !mobile || !password) {
            return res.status(400).json({ success: false, error: 'All fields are required' });
        }

        // Check if user already exists
        const existing = await db.get(
            'SELECT id FROM users WHERE LOWER(email) = LOWER(?) OR mobile = ?',
            [email.trim(), mobile.trim()]
        );

        if (existing) {
            return res.status(409).json({ success: false, error: 'An account with this email or mobile already exists' });
        }

        const result = await db.run(
            'INSERT INTO users (full_name, email, mobile, password, role) VALUES (?, ?, ?, ?, ?)',
            [full_name.trim(), email.trim().toLowerCase(), mobile.trim(), password, role || 'User']
        );

        // If customer role, create customer record if not present
        if (role === 'User') {
            await db.run(
                'INSERT OR IGNORE INTO customers (name, mobile, email) VALUES (?, ?, ?)',
                [full_name.trim(), mobile.trim(), email.trim().toLowerCase()]
            );
        }

        res.status(201).json({
            success: true,
            message: 'User registered successfully!',
            userId: result.lastID
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Helper: Clear all activeOtpStore keys associated with a record
function clearOtpRecord(record) {
    if (!record || !Array.isArray(record.keys)) return;
    for (const key of record.keys) {
        if (key) activeOtpStore.delete(key);
    }
}

app.post('/api/auth/forgot-password', async (req, res) => {
    try {
        const { identifier } = req.body;
        if (!identifier || !identifier.trim()) {
            return res.status(400).json({ success: false, error: 'Gmail / email address (or registered mobile) is required.' });
        }

        const cleanId = identifier.trim();
        const digits = cleanId.replace(/\D/g, '');
        const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

        let user = null;
        let fromUsersTable = false;

        // 1. Try finding in users table
        if (isValidEmail(cleanId)) {
            user = await db.get(
                'SELECT id, full_name, email, mobile, role FROM users WHERE LOWER(email) = LOWER(?)',
                [cleanId]
            );
        } else if (last10.length === 10) {
            user = await db.get(
                `SELECT id, full_name, email, mobile, role FROM users 
                 WHERE mobile = ? OR mobile LIKE ? OR REPLACE(REPLACE(REPLACE(mobile, ' ', ''), '-', ''), '+91', '') LIKE ?`,
                [cleanId, `%${last10}`, `%${last10}`]
            );
        }
        if (user) {
            fromUsersTable = true;
        }

        // 2. If not found in users, check customers table
        if (!user) {
            if (isValidEmail(cleanId)) {
                const customer = await db.get(
                    'SELECT id, name as full_name, email, mobile FROM customers WHERE LOWER(email) = LOWER(?)',
                    [cleanId]
                );
                if (customer) user = { ...customer, id: null, role: 'User' };
            } else if (last10.length === 10) {
                const customer = await db.get(
                    `SELECT id, name as full_name, email, mobile FROM customers 
                     WHERE mobile = ? OR mobile LIKE ?`,
                    [cleanId, `%${last10}`]
                );
                if (customer) user = { ...customer, id: null, role: 'User' };
            }
        }

        // 3. Support recovery for valid email addresses even if not yet seeded in users table
        if (!user) {
            if (isValidEmail(cleanId)) {
                user = {
                    id: null,
                    full_name: cleanId.split('@')[0],
                    email: cleanId.toLowerCase(),
                    mobile: '0000000000',
                    role: 'User'
                };
            } else {
                return res.status(404).json({
                    success: false,
                    error: 'No account with a registered email was found. Please enter your Gmail address.'
                });
            }
        }

        if (!isValidEmail(user.email)) {
            return res.status(400).json({
                success: false,
                error: 'No valid email address is linked to this account. Please enter your Gmail address directly.'
            });
        }

        // Generate cryptographically secure 6-digit OTP
        const otp = crypto.randomInt(100000, 1000000).toString();
        const expiresAt = Date.now() + 10 * 60 * 1000; // 10 minutes validity

        // Send OTP via Gmail SMTP
        const dispatchResult = await sendEmailOtp(user, otp);

        if (!dispatchResult.emailSent) {
            const statusCode = dispatchResult.errorCode === 'SMTP_NOT_CONFIGURED' ? 503 : 502;
            return res.status(statusCode).json({
                success: false,
                code: dispatchResult.errorCode,
                gmailUser: (process.env.GMAIL_USER || '').trim(),
                error: dispatchResult.errorDetail
            });
        }

        const validUserMobile = user.mobile && String(user.mobile).trim() !== '0000000000'
            ? String(user.mobile).trim()
            : null;
        const keys = Array.from(new Set([
            cleanId.toLowerCase(),
            user.email ? user.email.toLowerCase() : null,
            dispatchResult.targetEmail ? dispatchResult.targetEmail.toLowerCase() : null,
            validUserMobile,
            last10 && last10.length === 10 ? last10 : null
        ].filter(Boolean)));

        const otpRecord = {
            otp,
            expiresAt,
            userId: fromUsersTable ? user.id : null,
            fromUsersTable,
            user,
            targetEmail: dispatchResult.targetEmail,
            verified: false,
            resetToken: null,
            attempts: 0,
            keys
        };

        for (const key of keys) {
            activeOtpStore.set(key, otpRecord);
        }

        res.json({
            success: true,
            message: `A 6-digit OTP has been sent to your Gmail (${dispatchResult.emailMasked}).`,
            emailMasked: dispatchResult.emailMasked,
            gmailSent: true,
            redirectedFromDemo: dispatchResult.redirectedFromDemo,
            expiresInSeconds: 600
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/auth/verify-otp', async (req, res) => {
    try {
        const { identifier, otp } = req.body;
        if (!identifier || !otp) {
            return res.status(400).json({ success: false, error: 'Email identifier and 6-digit OTP code are required.' });
        }

        const cleanId = identifier.trim().toLowerCase();
        const digits = cleanId.replace(/\D/g, '');
        const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

        const stored = activeOtpStore.get(cleanId) ||
                       (last10.length === 10 ? activeOtpStore.get(last10) : null) ||
                       activeOtpStore.get(identifier.trim());

        if (!stored) {
            return res.status(400).json({ success: false, error: 'No active OTP found. Please request a new OTP to your Gmail.' });
        }

        if (Date.now() > stored.expiresAt) {
            clearOtpRecord(stored);
            return res.status(400).json({ success: false, error: 'OTP has expired. Please request a new OTP.' });
        }

        if (stored.otp !== otp.trim()) {
            stored.attempts = (stored.attempts || 0) + 1;
            if (stored.attempts >= 5) {
                clearOtpRecord(stored);
                return res.status(429).json({ success: false, error: 'Too many invalid OTP attempts. Please request a new OTP.' });
            }
            return res.status(400).json({ success: false, error: 'Incorrect OTP code. Please check your Gmail inbox or Spam folder.' });
        }

        stored.verified = true;
        stored.resetToken = crypto.randomBytes(24).toString('hex');
        stored.expiresAt = Date.now() + 10 * 60 * 1000;

        res.json({
            success: true,
            resetToken: stored.resetToken,
            message: 'Email OTP verified successfully! You may now set your new password.'
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/auth/reset-password', async (req, res) => {
    try {
        const { identifier, newPassword, resetToken } = req.body;
        if (!identifier || !newPassword) {
            return res.status(400).json({ success: false, error: 'Account identifier and new password are required.' });
        }

        if (newPassword.length < 6) {
            return res.status(400).json({ success: false, error: 'Password must be at least 6 characters long.' });
        }

        const cleanId = identifier.trim();
        const digits = cleanId.replace(/\D/g, '');
        const last10 = digits.length >= 10 ? digits.slice(-10) : digits;

        const stored = activeOtpStore.get(cleanId.toLowerCase()) ||
                       (last10.length === 10 ? activeOtpStore.get(last10) : null) ||
                       activeOtpStore.get(cleanId);

        if (!stored || !stored.verified || Date.now() > stored.expiresAt || !resetToken || stored.resetToken !== resetToken) {
            return res.status(403).json({
                success: false,
                error: 'OTP verification required or session expired. Please verify your Gmail OTP again.'
            });
        }

        const lookupEmail = (stored.user && stored.user.email)
            ? stored.user.email.toLowerCase()
            : (isValidEmail(cleanId) ? cleanId.toLowerCase() : '');
        const storedMobile = (stored.user && stored.user.mobile && String(stored.user.mobile).trim() !== '0000000000')
            ? String(stored.user.mobile).trim()
            : '';
        const lookupMobile = storedMobile || (last10.length === 10 ? last10 : '');

        let existingUser = null;
        if (stored.fromUsersTable && stored.userId) {
            existingUser = await db.get('SELECT id FROM users WHERE id = ?', [stored.userId]);
        }
        if (!existingUser && lookupEmail) {
            existingUser = await db.get('SELECT id FROM users WHERE LOWER(email) = LOWER(?)', [lookupEmail]);
        }
        if (!existingUser && lookupMobile && lookupMobile.length === 10) {
            existingUser = await db.get(
                `SELECT id FROM users 
                 WHERE mobile = ? OR mobile LIKE ? OR REPLACE(REPLACE(REPLACE(mobile, ' ', ''), '-', ''), '+91', '') LIKE ?`,
                [lookupMobile, `%${lookupMobile}`, `%${lookupMobile}`]
            );
        }

        if (existingUser) {
            await db.run(
                'UPDATE users SET password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [newPassword, existingUser.id]
            );
        } else {
            const emailToUse = lookupEmail || `${lookupMobile || 'user'}@gbconstruction.local`;
            const mobileToUse = lookupMobile && lookupMobile.length === 10 ? lookupMobile : '0000000000';
            const fullName = (stored.user && stored.user.full_name) || emailToUse.split('@')[0];
            await db.run(
                'INSERT INTO users (full_name, email, mobile, password, role) VALUES (?, ?, ?, ?, ?)',
                [fullName, emailToUse, mobileToUse, newPassword, (stored.user && stored.user.role) || 'User']
            );
        }

        clearOtpRecord(stored);

        res.json({
            success: true,
            message: 'Password changed successfully! You can now log in with your new password.'
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Diagnostic API: Check Gmail SMTP configuration status
app.get('/api/auth/verify-smtp', async (req, res) => {
    const { gmailUser, gmailPass } = getGmailConfig();

    if (!gmailUser || !gmailPass) {
        return res.json({
            configured: false,
            gmailUser: gmailUser || null,
            message: 'Gmail credentials not configured. Please set GMAIL_USER and GMAIL_PASS in .env'
        });
    }

    try {
        const transporter = createGmailTransporter(gmailUser, gmailPass);
        await transporter.verify();
        res.json({
            configured: true,
            success: true,
            gmailUser,
            message: '✅ Gmail SMTP connection verified! Live OTP dispatch is ACTIVE.'
        });
    } catch (err) {
        const errMsg = err && err.message ? err.message : 'Unknown SMTP error';
        const codeAndMsg = `${err && err.code ? err.code : ''} ${errMsg}`;
        const isTlsCertErr = /certificate|self-signed|UNABLE_TO_VERIFY|ESOCKET/i.test(codeAndMsg);
        const isTimeoutOrNetErr = /timeout|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH/i.test(codeAndMsg);
        const friendlyMessage = isTlsCertErr
            ? `❌ SSL/TLS Certificate Error (${errMsg}). If an antivirus Mail Shield (such as Avast) is scanning outbound SMTP SSL traffic, disable Mail Shield SSL scanning and restart the server.`
            : isTimeoutOrNetErr
                ? `❌ Network/Connection Error (${errMsg}). Could not reach smtp.gmail.com. Check your internet connection or firewall/antivirus settings.`
                : '❌ Gmail Authentication Failed. Please check if Google 16-character App Password is correct.';
        res.json({
            configured: true,
            success: false,
            gmailUser,
            error: errMsg,
            message: friendlyMessage
        });
    }
});

// 3. Customers API
app.get('/api/customers', async (req, res) => {
    try {
        const customers = await db.query('SELECT * FROM customers ORDER BY id DESC');
        res.json({ success: true, data: customers });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/customers', async (req, res) => {
    try {
        const { name, mobile, email, company, city, address } = req.body;
        if (!name || !mobile) {
            return res.status(400).json({ success: false, error: 'Name and mobile number are required' });
        }

        const result = await db.run(
            'INSERT INTO customers (name, mobile, email, company, city, address) VALUES (?, ?, ?, ?, ?, ?)',
            [name, mobile, email || '', company || '', city || '', address || '']
        );

        res.status(201).json({ success: true, id: result.lastID, message: 'Customer added successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/customers/:id', async (req, res) => {
    try {
        const { name, mobile, email, company, city, address } = req.body;
        await db.run(
            'UPDATE customers SET name = ?, mobile = ?, email = ?, company = ?, city = ?, address = ? WHERE id = ?',
            [name, mobile, email || '', company || '', city || '', address || '', req.params.id]
        );
        res.json({ success: true, message: 'Customer updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/customers/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM customers WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Customer deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 4. Suppliers API
app.get('/api/suppliers', async (req, res) => {
    try {
        const suppliers = await db.query('SELECT * FROM suppliers ORDER BY id DESC');
        res.json({ success: true, data: suppliers });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/suppliers', async (req, res) => {
    try {
        const { name, contact, email, material_supplied, address } = req.body;
        if (!name || !contact) {
            return res.status(400).json({ success: false, error: 'Supplier name and contact are required' });
        }

        const result = await db.run(
            'INSERT INTO suppliers (name, contact, email, material_supplied, address) VALUES (?, ?, ?, ?, ?)',
            [name, contact, email || '', material_supplied || '', address || '']
        );

        res.status(201).json({ success: true, id: result.lastID, message: 'Supplier added successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/suppliers/:id', async (req, res) => {
    try {
        const { name, contact, email, material_supplied, address } = req.body;
        await db.run(
            'UPDATE suppliers SET name = ?, contact = ?, email = ?, material_supplied = ?, address = ? WHERE id = ?',
            [name, contact, email || '', material_supplied || '', address || '', req.params.id]
        );
        res.json({ success: true, message: 'Supplier updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/suppliers/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM suppliers WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Supplier deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 5. Materials API
app.get('/api/materials', async (req, res) => {
    try {
        const materials = await db.query('SELECT * FROM materials ORDER BY id ASC');
        res.json({ success: true, data: materials });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/materials', async (req, res) => {
    try {
        const { name, type, unit, price_per_unit, min_stock_level } = req.body;
        if (!name || !type || !unit) {
            return res.status(400).json({ success: false, error: 'Name, type, and unit are required' });
        }

        const result = await db.run(
            'INSERT INTO materials (name, type, unit, price_per_unit, min_stock_level) VALUES (?, ?, ?, ?, ?)',
            [name, type, unit, parseFloat(price_per_unit) || 0, parseFloat(min_stock_level) || 0]
        );

        res.status(201).json({ success: true, id: result.lastID, message: 'Material added successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/materials/:id', async (req, res) => {
    try {
        const { name, type, unit, price_per_unit, min_stock_level } = req.body;
        await db.run(
            'UPDATE materials SET name = ?, type = ?, unit = ?, price_per_unit = ?, min_stock_level = ? WHERE id = ?',
            [name, type, unit, parseFloat(price_per_unit) || 0, parseFloat(min_stock_level) || 0, req.params.id]
        );
        res.json({ success: true, message: 'Material updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/materials/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM materials WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Material deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 6. Raw Inward & Raw Stock API
app.get('/api/raw-inward', async (req, res) => {
    try {
        const inward = await db.query('SELECT * FROM raw_inward ORDER BY id DESC');
        res.json({ success: true, data: inward });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/raw-inward', async (req, res) => {
    try {
        const { date, material, material_type, qty, unit, supplier_name, supplier_contact, vehicle_no, invoice_no } = req.body;
        const parsedQty = parseFloat(qty) || 0;

        const result = await db.run(
            'INSERT INTO raw_inward (date, material, material_type, qty, unit, supplier_name, supplier_contact, vehicle_no, invoice_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [date || new Date().toISOString().split('T')[0], material, material_type, parsedQty, unit, supplier_name, supplier_contact || '', vehicle_no || '', invoice_no || '']
        );

        // Update or insert into raw_stock automatically
        const stockKey = `${material} - ${material_type}`;
        const existingStock = await db.get('SELECT * FROM raw_stock WHERE stock_key = ?', [stockKey]);

        if (existingStock) {
            await db.run('UPDATE raw_stock SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE stock_key = ?', [parsedQty, stockKey]);
        } else {
            await db.run(
                'INSERT INTO raw_stock (stock_key, material_name, material_type, quantity, unit) VALUES (?, ?, ?, ?, ?)',
                [stockKey, material, material_type, parsedQty, unit]
            );
        }

        res.status(201).json({ success: true, id: result.lastID, message: 'Raw material inward logged and stock updated' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/raw-inward/:id', async (req, res) => {
    try {
        const { date, material, material_type, qty, unit, supplier_name, supplier_contact, vehicle_no, invoice_no } = req.body;
        await db.run(
            'UPDATE raw_inward SET date = ?, material = ?, material_type = ?, qty = ?, unit = ?, supplier_name = ?, supplier_contact = ?, vehicle_no = ?, invoice_no = ? WHERE id = ?',
            [date, material, material_type, parseFloat(qty) || 0, unit, supplier_name, supplier_contact || '', vehicle_no || '', invoice_no || '', req.params.id]
        );
        res.json({ success: true, message: 'Inward entry updated' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/raw-inward/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM raw_inward WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Inward entry deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/raw-stock', async (req, res) => {
    try {
        const stock = await db.query('SELECT * FROM raw_stock ORDER BY id ASC');
        const stockMap = {};
        stock.forEach(item => {
            stockMap[item.stock_key] = item.quantity;
        });
        res.json({ success: true, data: stock, stockMap });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 7. Orders API
// Helper: match stock for material
function matchStockForMaterial(materialName, finishedStockList) {
    if (!materialName) return { available: 0, unit: 'Cu.M', item: null };
    const matKey = String(materialName).toLowerCase().trim();
    let found = (finishedStockList || []).find(f => f.material_name.toLowerCase().trim() === matKey);
    if (!found) {
        found = (finishedStockList || []).find(f => {
            const fName = f.material_name.toLowerCase().trim();
            return fName.includes(matKey) || matKey.includes(fName);
        });
    }
    if (!found) {
        const keywords = ['m20', 'm25', 'm30', 'm35', 'm40', 'bitumen', 'vg-30', 'vg-10', 'vg-40', 'bc', 'dbm', 'khadi', 'sand'];
        for (const kw of keywords) {
            if (matKey.includes(kw)) {
                found = (finishedStockList || []).find(f => f.material_name.toLowerCase().includes(kw));
                if (found) break;
            }
        }
    }
    return {
        available: found ? (parseFloat(found.quantity) || 0) : 0,
        unit: found ? found.unit : (matKey.includes('rmc') || matKey.includes('concrete') ? 'Cu.M' : (matKey.includes('bitumen') ? 'MT' : 'Cu.M')),
        item: found || null
    };
}

app.get('/api/orders', async (req, res) => {
    try {
        const orders = await db.query('SELECT * FROM orders ORDER BY id DESC');
        const finishedStockList = await db.query('SELECT * FROM finished_stock');
        
        const enriched = (orders || []).map(o => {
            const match = matchStockForMaterial(o.material, finishedStockList);
            const reqQty = parseFloat(o.qty) || 0;
            const isAvail = match.available >= reqQty;
            return {
                ...o,
                available_stock: match.available,
                stock_unit: match.unit,
                is_stock_available: isAvail,
                stock_deficit: Math.max(0, reqQty - match.available)
            };
        });

        res.json({ success: true, data: enriched });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/orders', async (req, res) => {
    try {
        const { customer_name, customer_mobile, material, grade, qty, unit, site_location, delivery_date, delivery_time, note, rate_per_unit, status } = req.body;
        const parsedQty = parseFloat(qty) || 0;
        const parsedRate = parseFloat(rate_per_unit) || 0;
        const totalAmount = parsedQty * parsedRate;
        const orderNo = `ORD-${Date.now().toString().slice(-6)}`;
        const validDeliveryDate = (delivery_date && String(delivery_date).trim()) ? String(delivery_date).trim() : new Date().toISOString().split('T')[0];
        const initialStatus = status || 'Pending'; // Default is Pending until Manager verifies material!

        // Check/Add customer safely
        if (customer_mobile) {
            try {
                const existingCust = await db.get('SELECT id FROM customers WHERE mobile = ?', [customer_mobile]);
                if (!existingCust) {
                    await db.run(
                        'INSERT INTO customers (name, mobile, address) VALUES (?, ?, ?)',
                        [customer_name, customer_mobile, site_location || '']
                    );
                }
            } catch (cErr) {
                console.warn('Customer check/insert warning:', cErr.message);
            }
        }

        const result = await db.run(
            'INSERT INTO orders (order_no, customer_name, customer_mobile, material, grade, qty, unit, site_location, delivery_date, delivery_time, rate_per_unit, total_amount, note, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [orderNo, customer_name, customer_mobile, material, grade || material, parsedQty, unit || 'Cu.M', site_location || '', validDeliveryDate, delivery_time || '10:00 AM', parsedRate, totalAmount, note || '', initialStatus]
        );

        // Real-Time Broadcast: Notify Plant Manager & Admin instantly!
        broadcastRealtime('order_created', {
            id: result.lastID,
            orderNo,
            customer_name,
            customer_mobile,
            material,
            grade: grade || material,
            qty: parsedQty,
            unit: unit || 'Cu.M',
            site_location: site_location || '',
            delivery_date: validDeliveryDate,
            totalAmount,
            status: initialStatus
        });

        res.status(201).json({
            success: true,
            id: result.lastID,
            orderNo,
            status: initialStatus,
            message: 'Order saved successfully in Database! Plant manager will verify material stock and confirm.'
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Manager: Check material availability for specific order
app.get('/api/orders/:id/check-stock', async (req, res) => {
    try {
        const order = await db.get('SELECT * FROM orders WHERE id = ?', [req.params.id]);
        if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

        const finishedStockList = await db.query('SELECT * FROM finished_stock');
        const match = matchStockForMaterial(order.material, finishedStockList);
        const reqQty = parseFloat(order.qty) || 0;
        const isAvail = match.available >= reqQty;
        const rawStock = await db.query('SELECT * FROM raw_stock ORDER BY id ASC');

        res.json({
            success: true,
            orderId: order.id,
            orderNo: order.order_no,
            customerName: order.customer_name,
            material: order.material,
            requestedQty: reqQty,
            availableStock: match.available,
            unit: match.unit,
            isAvailable: isAvail,
            deficit: Math.max(0, reqQty - match.available),
            rawStock
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Manager: Verify material & Confirm order (with stock deduction in database)
app.post('/api/orders/:id/confirm', async (req, res) => {
    try {
        const orderId = req.params.id;
        const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

        const reqQty = parseFloat(order.qty) || 0;
        const finishedStockList = await db.query('SELECT * FROM finished_stock');
        const match = matchStockForMaterial(order.material, finishedStockList);
        
        let previousStock = match.available;
        let remainingStock = match.available;

        // Deduct from finished stock if item exists
        if (match.item) {
            remainingStock = Math.max(0, match.available - reqQty);
            await db.run(
                'UPDATE finished_stock SET quantity = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [remainingStock, match.item.id]
            );
        }

        // Update order status to Confirmed in database without dialect-specific || concatenation
        const existingNote = (order.note || '').trim();
        const confirmNoteText = (req.body && req.body.note && String(req.body.note).trim())
            ? `Note: ${String(req.body.note).trim()}`
            : 'Confirmed by Plant Manager (Stock Verified)';
        const updatedNote = existingNote ? `${existingNote} | ${confirmNoteText}` : confirmNoteText;
        await db.run(
            'UPDATE orders SET status = ?, note = ?, rejection_reason = NULL WHERE id = ?',
            ['Confirmed', updatedNote, orderId]
        );

        // Real-Time Broadcast: Notify Customer & Admin instantly!
        broadcastRealtime('order_confirmed', {
            orderId,
            orderNo: order.order_no,
            status: 'Confirmed',
            customer_name: order.customer_name,
            customer_mobile: order.customer_mobile,
            material: order.material,
            qty: reqQty,
            unit: match.unit,
            remainingStock
        });

        res.json({
            success: true,
            message: `Order #${order.order_no} confirmed successfully! Plant material stock updated in Database.`,
            status: 'Confirmed',
            orderNo: order.order_no,
            previousStock,
            remainingStock,
            deducted: Math.min(previousStock, reqQty)
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Manager: Reject order if material is unavailable or cancelled
app.post('/api/orders/:id/reject', async (req, res) => {
    try {
        const orderId = req.params.id;
        const reason = (req.body && req.body.reason && String(req.body.reason).trim()) || 'Material stock unavailable';
        const order = await db.get('SELECT * FROM orders WHERE id = ?', [orderId]);
        if (!order) return res.status(404).json({ success: false, error: 'Order not found' });

        // Store order status and rejection reason in separate columns
        await db.run(
            'UPDATE orders SET status = ?, rejection_reason = ? WHERE id = ?',
            ['Rejected', reason, orderId]
        );

        // Real-Time Broadcast: Notify Customer & Admin instantly!
        broadcastRealtime('order_rejected', {
            orderId,
            orderNo: order.order_no,
            status: 'Rejected',
            rejection_reason: reason,
            customer_name: order.customer_name,
            customer_mobile: order.customer_mobile,
            reason
        });

        res.json({
            success: true,
            message: `Order #${order.order_no} rejected. Reason: ${reason}`,
            status: 'Rejected',
            rejection_reason: reason
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/orders/:id', async (req, res) => {
    try {
        const { customer_name, customer_mobile, material, grade, qty, unit, site_location, delivery_date, delivery_time, rate_per_unit, total_amount, status, note, rejection_reason } = req.body;
        const existing = await db.get('SELECT rejection_reason FROM orders WHERE id = ?', [req.params.id]);
        if (!existing) return res.status(404).json({ success: false, error: 'Order not found' });

        const parsedQty = parseFloat(qty) || 0;
        const parsedRate = parseFloat(rate_per_unit) || 0;
        const tot = total_amount !== undefined ? parseFloat(total_amount) : (parsedQty * parsedRate);
        const nextStatus = status || 'Pending';
        const nextRejectionReason = nextStatus === 'Rejected'
            ? ((rejection_reason !== undefined ? String(rejection_reason).trim() : existing.rejection_reason) || 'Material stock unavailable')
            : (rejection_reason !== undefined ? rejection_reason : null);

        await db.run(
            'UPDATE orders SET customer_name = ?, customer_mobile = ?, material = ?, grade = ?, qty = ?, unit = ?, site_location = ?, delivery_date = ?, delivery_time = ?, rate_per_unit = ?, total_amount = ?, status = ?, rejection_reason = ?, note = ? WHERE id = ?',
            [customer_name, customer_mobile, material, grade || material, parsedQty, unit || 'Cu.M', site_location || '', delivery_date || '', delivery_time || '', parsedRate, tot, nextStatus, nextRejectionReason, note || '', req.params.id]
        );
        res.json({ success: true, message: 'Order updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/orders/:id/status', async (req, res) => {
    try {
        const { status, rejection_reason, reason } = req.body;
        if (status === 'Rejected') {
            const rejReason = (rejection_reason && String(rejection_reason).trim()) || (reason && String(reason).trim()) || 'Material stock unavailable';
            await db.run('UPDATE orders SET status = ?, rejection_reason = ? WHERE id = ?', [status, rejReason, req.params.id]);
        } else {
            await db.run('UPDATE orders SET status = ?, rejection_reason = NULL WHERE id = ?', [status, req.params.id]);
        }
        res.json({ success: true, message: `Order status updated to ${status}` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/orders/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM orders WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Order deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 8. Production & Finished Stock API
app.get('/api/production', async (req, res) => {
    try {
        const production = await db.query('SELECT * FROM production ORDER BY id DESC');
        res.json({ success: true, data: production });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/production', async (req, res) => {
    try {
        const { date, material_grade, qty, unit, plant_id, cement_used, khadi_used, admixture_used, operator } = req.body;
        const parsedQty = parseFloat(qty) || 0;
        const batchNo = `BATCH-${Date.now().toString().slice(-6)}`;

        const result = await db.run(
            'INSERT INTO production (batch_no, date, material_grade, qty, unit, plant_id, cement_used, khadi_used, admixture_used, operator, status) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [batchNo, date || new Date().toISOString().split('T')[0], material_grade, parsedQty, unit || 'm³', plant_id || 'Plant-01', parseFloat(cement_used) || 0, parseFloat(khadi_used) || 0, parseFloat(admixture_used) || 0, operator || 'Operator', 'Completed']
        );

        // Update finished stock
        const existingFs = await db.get('SELECT * FROM finished_stock WHERE material_name = ?', [material_grade]);
        if (existingFs) {
            await db.run('UPDATE finished_stock SET quantity = quantity + ?, updated_at = CURRENT_TIMESTAMP WHERE material_name = ?', [parsedQty, material_grade]);
        } else {
            await db.run(
                'INSERT INTO finished_stock (material_name, quantity, unit) VALUES (?, ?, ?)',
                [material_grade, parsedQty, unit || 'm³']
            );
        }

        res.status(201).json({ success: true, id: result.lastID, batchNo, message: 'Production log saved and finished stock incremented' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/production/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM production WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Production log deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/finished-stock', async (req, res) => {
    try {
        const stock = await db.query('SELECT * FROM finished_stock ORDER BY id ASC');
        const stockMap = {};
        stock.forEach(item => {
            stockMap[item.material_name] = item.quantity;
        });
        res.json({ success: true, data: stock, stockMap });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 9. Vehicles / Fleet API
app.get('/api/vehicles', async (req, res) => {
    try {
        const vehicles = await db.query('SELECT * FROM vehicles ORDER BY id ASC');
        res.json({ success: true, data: vehicles });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/vehicles', async (req, res) => {
    try {
        const { number, model, type, driver, driver_contact, capacity, status } = req.body;
        if (!number) {
            return res.status(400).json({ success: false, error: 'Vehicle number is required' });
        }

        const result = await db.run(
            'INSERT INTO vehicles (number, model, type, driver, driver_contact, capacity, status, available) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [number, model || '', type || 'Transit Mixer', driver || '', driver_contact || '', capacity || '7.0 m³', status || 'Available', status === 'Available' ? 1 : 0]
        );

        res.status(201).json({ success: true, id: result.lastID, message: 'Vehicle added to fleet' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/vehicles/:id', async (req, res) => {
    try {
        const { number, model, type, driver, driver_contact, capacity, status } = req.body;
        await db.run(
            'UPDATE vehicles SET number = ?, model = ?, type = ?, driver = ?, driver_contact = ?, capacity = ?, status = ?, available = ? WHERE id = ?',
            [number, model || '', type || 'Transit Mixer', driver || '', driver_contact || '', capacity || '7.0 m³', status || 'Available', status === 'Available' ? 1 : 0, req.params.id]
        );
        res.json({ success: true, message: 'Vehicle updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/vehicles/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM vehicles WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Vehicle deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 10. Trips & Deliveries API
app.get('/api/trips', async (req, res) => {
    try {
        const trips = await db.query('SELECT * FROM trips ORDER BY id DESC');
        res.json({ success: true, data: trips });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/trips', async (req, res) => {
    try {
        const { order_id, vehicle_number, driver_name, customer_name, material, qty, unit, site_location } = req.body;
        const tripNo = `TRP-${Date.now().toString().slice(-4)}`;

        const result = await db.run(
            'INSERT INTO trips (trip_no, order_id, vehicle_number, driver_name, customer_name, material, qty, unit, site_location, status, start_time) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, CURRENT_TIMESTAMP)',
            [tripNo, order_id || null, vehicle_number, driver_name || 'Driver', customer_name || '', material, parseFloat(qty) || 0, unit || 'm³', site_location || '', 'Dispatched']
        );

        // Mark vehicle as On Trip
        await db.run('UPDATE vehicles SET status = "On Trip", available = 0 WHERE number = ?', [vehicle_number]);

        res.status(201).json({ success: true, id: result.lastID, tripNo, message: 'Trip dispatched successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/trips/:id/complete', async (req, res) => {
    try {
        const { proof_image_url, notes, slip_no, receiver_name } = req.body;
        const trip = await db.get('SELECT * FROM trips WHERE id = ?', [req.params.id]);

        if (trip) {
            await db.run(
                'UPDATE trips SET status = "Completed", completed_time = CURRENT_TIMESTAMP, proof_image_url = ?, slip_no = ?, receiver_name = ?, notes = ? WHERE id = ?',
                [proof_image_url || trip.proof_image_url || '', slip_no || trip.slip_no || '', receiver_name || trip.receiver_name || '', notes || 'Delivered to site successfully', req.params.id]
            );

            // Free vehicle
            if (trip.vehicle_number) {
                await db.run('UPDATE vehicles SET status = "Available", available = 1 WHERE number = ?', [trip.vehicle_number]);
            }
        }

        res.json({ success: true, message: 'Trip marked as completed and delivery slip stored' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/trips/:id/milestone', async (req, res) => {
    try {
        const { status } = req.body;
        if (!status) {
            return res.status(400).json({ success: false, error: 'Status is required' });
        }

        await db.run('UPDATE trips SET status = ? WHERE id = ?', [status, req.params.id]);
        res.json({ success: true, message: `Trip milestone updated to: ${status}` });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/trips/:id', async (req, res) => {
    try {
        const { vehicle_number, driver_name, customer_name, material, qty, unit, site_location, status, slip_no, receiver_name, notes } = req.body;
        await db.run(
            'UPDATE trips SET vehicle_number = ?, driver_name = ?, customer_name = ?, material = ?, qty = ?, unit = ?, site_location = ?, status = ?, slip_no = ?, receiver_name = ?, notes = ? WHERE id = ?',
            [vehicle_number, driver_name || '', customer_name || '', material, parseFloat(qty) || 0, unit || 'Cu.M', site_location || '', status || 'Dispatched', slip_no || '', receiver_name || '', notes || '', req.params.id]
        );
        res.json({ success: true, message: 'Trip updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/trips/:id', async (req, res) => {
    try {
        const trip = await db.get('SELECT * FROM trips WHERE id = ?', [req.params.id]);
        if (trip && trip.vehicle_number) {
            await db.run('UPDATE vehicles SET status = "Available", available = 1 WHERE number = ?', [trip.vehicle_number]);
        }
        await db.run('DELETE FROM trips WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Trip deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 11. Diesel / Fuel Logs API
app.get('/api/diesel-logs', async (req, res) => {
    try {
        const logs = await db.query('SELECT * FROM diesel_logs ORDER BY id DESC');
        res.json({ success: true, data: logs });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/diesel-logs', async (req, res) => {
    try {
        const { date, vehicle_number, driver_name, liters, rate_per_liter, amount, odometer_reading, slip_no } = req.body;
        const parsedLiters = parseFloat(liters) || 0;
        const parsedRate = parseFloat(rate_per_liter) || 0;
        const totalAmt = parseFloat(amount) || (parsedLiters * parsedRate);

        const result = await db.run(
            'INSERT INTO diesel_logs (date, vehicle_number, driver_name, liters, rate_per_liter, amount, odometer_reading, slip_no) VALUES (?, ?, ?, ?, ?, ?, ?, ?)',
            [date || new Date().toISOString().split('T')[0], vehicle_number, driver_name || '', parsedLiters, parsedRate, totalAmt, parseFloat(odometer_reading) || 0, slip_no || '']
        );

        res.status(201).json({ success: true, id: result.lastID, message: 'Fuel entry saved' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/diesel-logs/:id', async (req, res) => {
    try {
        const { date, vehicle_number, driver_name, liters, rate_per_liter, amount, odometer_reading, slip_no } = req.body;
        const parsedLiters = parseFloat(liters) || 0;
        const parsedRate = parseFloat(rate_per_liter) || 0;
        const tot = amount ? parseFloat(amount) : (parsedLiters * parsedRate);
        await db.run(
            'UPDATE diesel_logs SET date = ?, vehicle_number = ?, driver_name = ?, liters = ?, rate_per_liter = ?, amount = ?, odometer_reading = ?, slip_no = ? WHERE id = ?',
            [date, vehicle_number, driver_name || '', parsedLiters, parsedRate, tot, parseFloat(odometer_reading) || 0, slip_no || '', req.params.id]
        );
        res.json({ success: true, message: 'Diesel log updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/diesel-logs/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM diesel_logs WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Fuel log deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 12. Finance & Payments API
app.get('/api/payments', async (req, res) => {
    try {
        const payments = await db.query('SELECT * FROM payments ORDER BY id DESC');
        res.json({ success: true, data: payments });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.post('/api/payments', async (req, res) => {
    try {
        const { date, customer_name, order_id, amount, mode, reference_no, notes } = req.body;
        const payNo = `PAY-${Date.now().toString().slice(-6)}`;

        const result = await db.run(
            'INSERT INTO payments (payment_no, date, customer_name, order_id, amount, mode, reference_no, status, notes) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)',
            [payNo, date || new Date().toISOString().split('T')[0], customer_name, order_id || null, parseFloat(amount) || 0, mode || 'UPI / Online Transfer', reference_no || '', 'Received', notes || '']
        );

        res.status(201).json({ success: true, id: result.lastID, payNo, message: 'Payment recorded' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/payments/:id', async (req, res) => {
    try {
        const { date, customer_name, amount, mode, reference_no, status, notes } = req.body;
        await db.run(
            'UPDATE payments SET date = ?, customer_name = ?, amount = ?, mode = ?, reference_no = ?, status = ?, notes = ? WHERE id = ?',
            [date, customer_name, parseFloat(amount) || 0, mode || 'UPI', reference_no || '', status || 'Received', notes || '', req.params.id]
        );
        res.json({ success: true, message: 'Payment updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/payments/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM payments WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'Payment record deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 13. Users & Drivers Management API
app.get('/api/users', async (req, res) => {
    try {
        const users = await db.query('SELECT id, full_name, email, mobile, role, status, created_at, updated_at FROM users ORDER BY id ASC');
        res.json({ success: true, data: users });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.put('/api/users/:id', async (req, res) => {
    try {
        const { full_name, email, mobile, role, status, password } = req.body;
        if (password && password.trim()) {
            await db.run(
                'UPDATE users SET full_name = ?, email = ?, mobile = ?, role = ?, status = ?, password = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [full_name, email.toLowerCase(), mobile, role || 'User', status || 'Active', password.trim(), req.params.id]
            );
        } else {
            await db.run(
                'UPDATE users SET full_name = ?, email = ?, mobile = ?, role = ?, status = ?, updated_at = CURRENT_TIMESTAMP WHERE id = ?',
                [full_name, email.toLowerCase(), mobile, role || 'User', status || 'Active', req.params.id]
            );
        }
        res.json({ success: true, message: 'User updated successfully' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.delete('/api/users/:id', async (req, res) => {
    try {
        await db.run('DELETE FROM users WHERE id = ?', [req.params.id]);
        res.json({ success: true, message: 'User deleted' });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Driver Live Presence & Activity Store
const activeDriverSessions = new Map(); // key -> { name, mobile, vehicle, lastSeen, status, milestone, location }

app.post('/api/driver/heartbeat', async (req, res) => {
    try {
        const { name, mobile, vehicle, status, milestone, location } = req.body;
        const key = mobile || name || 'driver';
        const sessionData = {
            name: name || 'Logistics Senior Driver',
            mobile: mobile || '9876543212',
            vehicle: vehicle || 'MH-12-GB-1001',
            status: status || 'Online / On Duty',
            milestone: milestone || 'Ready at Plant',
            location: location || 'GB Construction Batching Plant, Patan',
            lastSeen: new Date().toISOString()
        };
        activeDriverSessions.set(key, sessionData);

        // Update user status in database to Online
        if (mobile) {
            try {
                await db.run('UPDATE users SET status = "Online" WHERE mobile = ? OR role = "Driver"', [mobile]);
            } catch (uErr) {}
        }

        // Real-Time Broadcast: Send Driver Heartbeat to Manager & Admin Live Panels
        broadcastRealtime('driver_heartbeat', sessionData);

        res.json({ success: true, session: sessionData });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/drivers/live', async (req, res) => {
    try {
        const driverUsers = await db.query('SELECT id, full_name, mobile, email, status, created_at FROM users WHERE role = "Driver"');
        const vehicles = await db.query('SELECT * FROM vehicles');
        const trips = await db.query('SELECT * FROM trips ORDER BY id DESC');

        const liveList = (driverUsers || []).map(d => {
            const session = activeDriverSessions.get(d.mobile) || activeDriverSessions.get(d.full_name);
            const assignedVeh = (vehicles || []).find(v => v.driver === d.full_name || v.driver_contact === d.mobile);
            const driverTrips = (trips || []).filter(t => t.driver_name === d.full_name || (assignedVeh && t.vehicle_number === assignedVeh.number));
            const activeTrip = driverTrips.find(t => t.status !== 'Completed');

            return {
                id: d.id,
                name: d.full_name,
                mobile: d.mobile,
                email: d.email,
                isOnline: !!session || d.status === 'Online' || d.status === 'Active',
                lastSeen: session ? session.lastSeen : d.created_at,
                assignedVehicle: assignedVeh ? assignedVeh.number : (session?.vehicle || 'MH-12-GB-1001'),
                vehicleModel: assignedVeh ? assignedVeh.model : 'Transit Mixer (RMC)',
                activeTrip: activeTrip || null,
                totalTrips: driverTrips.length,
                completedTrips: driverTrips.filter(t => t.status === 'Completed').length,
                currentMilestone: activeTrip ? activeTrip.status : (session ? session.milestone : 'Available'),
                status: activeTrip ? `On Delivery (${activeTrip.trip_no})` : (session ? 'Online / On Duty' : 'Available')
            };
        });

        res.json({ success: true, data: liveList });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// 13. Full State Sync Endpoint (for loading whole manager / admin state at once)
app.get('/api/state/full', async (req, res) => {
    try {
        const [
            customers,
            materials,
            inward,
            rawStockList,
            orders,
            production,
            finishedStockList,
            vehicles,
            trips,
            diesel,
            payments,
            users
        ] = await Promise.all([
            db.query('SELECT * FROM customers ORDER BY id DESC'),
            db.query('SELECT * FROM materials ORDER BY id ASC'),
            db.query('SELECT * FROM raw_inward ORDER BY id DESC'),
            db.query('SELECT * FROM raw_stock ORDER BY id ASC'),
            db.query('SELECT * FROM orders ORDER BY id DESC'),
            db.query('SELECT * FROM production ORDER BY id DESC'),
            db.query('SELECT * FROM finished_stock ORDER BY id ASC'),
            db.query('SELECT * FROM vehicles ORDER BY id ASC'),
            db.query('SELECT * FROM trips ORDER BY id DESC'),
            db.query('SELECT * FROM diesel_logs ORDER BY id DESC'),
            db.query('SELECT * FROM payments ORDER BY id DESC'),
            db.query('SELECT id, full_name, email, mobile, role, status FROM users ORDER BY id ASC')
        ]);

        const rawStock = {};
        rawStockList.forEach(item => {
            rawStock[item.stock_key] = item.quantity;
        });

        const finishedStock = {};
        finishedStockList.forEach(item => {
            finishedStock[item.material_name] = item.quantity;
        });

        const enrichedOrders = (orders || []).map(o => {
            const match = matchStockForMaterial(o.material, finishedStockList);
            const reqQty = parseFloat(o.qty) || 0;
            const isAvail = match.available >= reqQty;
            return {
                ...o,
                available_stock: match.available,
                stock_unit: match.unit,
                is_stock_available: isAvail,
                stock_deficit: Math.max(0, reqQty - match.available)
            };
        });

        const liveDrivers = (users || []).filter(u => u.role === 'Driver').map(d => {
            const session = activeDriverSessions.get(d.mobile) || activeDriverSessions.get(d.full_name);
            const assignedVeh = (vehicles || []).find(v => v.driver === d.full_name || v.driver_contact === d.mobile);
            const driverTrips = (trips || []).filter(t => t.driver_name === d.full_name || (assignedVeh && t.vehicle_number === assignedVeh.number));
            const activeTrip = driverTrips.find(t => t.status !== 'Completed');

            return {
                id: d.id,
                name: d.full_name,
                mobile: d.mobile,
                email: d.email,
                isOnline: !!session || d.status === 'Online',
                lastSeen: session ? session.lastSeen : null,
                assignedVehicle: assignedVeh ? assignedVeh.number : (session?.vehicle || 'Unassigned'),
                vehicleModel: assignedVeh ? assignedVeh.model : 'Transit Mixer',
                activeTrip: activeTrip || null,
                totalTrips: driverTrips.length,
                completedTrips: driverTrips.filter(t => t.status === 'Completed').length,
                status: activeTrip ? `On Delivery (${activeTrip.trip_no})` : (session ? 'Online / Ready' : 'Available')
            };
        });

        res.json({
            success: true,
            state: {
                customers,
                materials,
                inward,
                rawStock,
                orders: enrichedOrders,
                production,
                finishedStock,
                vehicles,
                trips,
                diesel,
                payments,
                users,
                drivers: liveDrivers
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

app.get('/api/state', async (req, res) => {
    try {
        const [
            customers,
            materials,
            inward,
            rawStockList,
            orders,
            production,
            finishedStockList,
            vehicles,
            trips,
            diesel,
            payments
        ] = await Promise.all([
            db.query('SELECT * FROM customers ORDER BY id DESC'),
            db.query('SELECT * FROM materials ORDER BY id ASC'),
            db.query('SELECT * FROM raw_inward ORDER BY id DESC'),
            db.query('SELECT * FROM raw_stock ORDER BY id ASC'),
            db.query('SELECT * FROM orders ORDER BY id DESC'),
            db.query('SELECT * FROM production ORDER BY id DESC'),
            db.query('SELECT * FROM finished_stock ORDER BY id ASC'),
            db.query('SELECT * FROM vehicles ORDER BY id ASC'),
            db.query('SELECT * FROM trips ORDER BY id DESC'),
            db.query('SELECT * FROM diesel_logs ORDER BY id DESC'),
            db.query('SELECT * FROM payments ORDER BY id DESC')
        ]);

        const rawStock = {};
        rawStockList.forEach(item => {
            rawStock[item.stock_key] = item.quantity;
        });

        const finishedStock = {};
        finishedStockList.forEach(item => {
            finishedStock[item.material_name] = item.quantity;
        });

        res.json({
            success: true,
            state: {
                customers,
                materials,
                inward,
                rawStock,
                orders,
                production,
                finishedStock,
                vehicles,
                trips,
                diesel,
                payments
            }
        });
    } catch (err) {
        res.status(500).json({ success: false, error: err.message });
    }
});

// Fallback 404 for unknown endpoints - redirect to landing page
app.use((req, res) => {
    if (req.accepts('html')) {
        res.redirect('/');
    } else {
        res.status(404).json({ success: false, error: 'Endpoint not found' });
    }
});

// Start Server on 0.0.0.0 for LAN, Mobile Phone & Wi-Fi Multi-Device Access
const server = app.listen(PORT, '0.0.0.0', async () => {
    try {
        await db.initDatabase();
    } catch (e) {
        console.warn('DB initialization check:', e.message);
    }

    // Resolve Local IPv4 address for instant mobile connectivity
    let localIp = '127.0.0.1';
    try {
        const os = require('os');
        const nets = os.networkInterfaces();
        for (const name of Object.keys(nets)) {
            for (const net of nets[name]) {
                if (net.family === 'IPv4' && !net.internal) {
                    localIp = net.address;
                    break;
                }
            }
        }
    } catch (e) {}

    console.log(`\n=============================================================`);
    console.log(`🚀 GB Construction Real-Time System is RUNNING`);
    console.log(`📡 Local Host:       http://localhost:${PORT}`);
    console.log(`📱 Mobile / Wi-Fi IP: http://${localIp}:${PORT}`);
    console.log(`⚡ Live Event Stream: http://${localIp}:${PORT}/api/realtime/events`);
    console.log(`📂 Database Engine:   ${db.getEngine().toUpperCase()} (${db.dbPath})`);
    console.log(`🌐 Real-Time Separate Modules:`);
    console.log(`   - Customer Portal:  http://${localIp}:${PORT}/login/user`);
    console.log(`   - Plant Manager:    http://${localIp}:${PORT}/login/manager`);
    console.log(`   - Fleet Driver:     http://${localIp}:${PORT}/login/driver`);
    console.log(`   - Admin Console:    http://${localIp}:${PORT}/login/admin`);
    console.log(`=============================================================\n`);
});

module.exports = app;
