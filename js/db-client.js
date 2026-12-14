/**
 * =========================================================================
 * InfraMat Database Client Connector SDK
 * File: js/db-client.js
 * Connects Frontend HTML Portals to Backend Database & REST API
 * =========================================================================
 */

(function (window) {
    const API_BASE = (window.location.protocol.startsWith('http')) 
        ? `${window.location.origin}/api` 
        : 'http://localhost:3000/api';

    let isServerConnected = false;
    let activeEngineName = 'SQLite 3';

    // Helper: Safe HTTP Request
    async function apiRequest(endpoint, method = 'GET', body = null) {
        try {
            const options = {
                method,
                headers: {
                    'Content-Type': 'application/json',
                    'Accept': 'application/json'
                }
            };
            if (body) {
                options.body = JSON.stringify(body);
            }

            const response = await fetch(`${API_BASE}${endpoint}`, options);
            if (!response.ok) {
                const errData = await response.json().catch(() => ({}));
                const err = new Error(errData.error || `Server responded with ${response.status}`);
                err.isHttpError = true;
                err.status = response.status;
                err.data = errData;
                throw err;
            }
            const data = await response.json();
            isServerConnected = true;
            if (data.activeEngine) {
                activeEngineName = data.activeEngine;
            }
            updateConnectionBadge(true);
            return data;
        } catch (error) {
            if (error.isHttpError) {
                throw error;
            }
            // Server offline or network issue -> Fallback mode
            isServerConnected = false;
            updateConnectionBadge(false);
            console.warn(`[InfraMat DB Client] API unreachable (${endpoint}), operating in Local Storage fallback mode.`, error.message);
            return null;
        }
    }

    // Clean Initial State for Real-Time Data Entry
    const defaultLocalState = {
        users: [],
        customers: [],
        suppliers: [],
        materials: [],
        rawStock: {},
        finishedStock: {},
        vehicles: [],
        orders: [],
        trips: [],
        inward: [],
        production: [],
        diesel: [],
        payments: []
    };

    function getLocalState() {
        const stored = localStorage.getItem('inframat_final_state');
        if (!stored) {
            localStorage.setItem('inframat_final_state', JSON.stringify(defaultLocalState));
            return defaultLocalState;
        }
        try {
            return JSON.parse(stored);
        } catch (e) {
            return defaultLocalState;
        }
    }

    function saveLocalState(state) {
        localStorage.setItem('inframat_final_state', JSON.stringify(state));
    }

    // =========================================================================
    // Core DB Interface
    // =========================================================================
    const DB = {
        apiBase: API_BASE,

        // 1. Health & Connection
        async checkHealth() {
            const res = await apiRequest('/stats');
            if (res && res.success) {
                isServerConnected = true;
                if (res.activeEngine) activeEngineName = res.activeEngine;
                updateConnectionBadge(true);
                return res;
            }
            isServerConnected = false;
            updateConnectionBadge(false);
            return {
                status: 'Local Storage Fallback Mode',
                isOnline: false,
                dbPath: 'Browser Local Storage'
            };
        },

        // 2. Authentication
        auth: {
            async login(identifier, password) {
                const res = await apiRequest('/auth/login', 'POST', { identifier, password });
                if (res && res.success) {
                    return res;
                }
                // Fallback authentication
                const state = getLocalState();
                const users = state.users || [];
                const user = users.find(u => 
                    (u.email && u.email.toLowerCase() === identifier.toLowerCase()) || (u.mobile && u.mobile === identifier)
                );
                if (!user) throw new Error('Account not found with this email or mobile.');
                if (user.password !== password) throw new Error('Incorrect password.');
                return { success: true, user, message: `Welcome back, ${user.full_name}!` };
            },

            async register(userData) {
                const res = await apiRequest('/auth/register', 'POST', userData);
                if (res && res.success) {
                    return res;
                }
                // Fallback register
                const state = getLocalState();
                if (!state.users) state.users = [];
                const exists = state.users.find(u => 
                    (u.email && u.email.toLowerCase() === userData.email.toLowerCase()) || (u.mobile && u.mobile === userData.mobile)
                );
                if (exists) throw new Error('An account with this email or mobile already exists.');
                const newUser = { id: (state.users.length || 0) + 1, ...userData };
                state.users.push(newUser);
                saveLocalState(state);
                return { success: true, userId: newUser.id, message: 'Account registered successfully!' };
            },

            async forgotPassword(identifier) {
                const res = await apiRequest('/auth/forgot-password', 'POST', { identifier });
                if (res) return res;
                throw new Error('Backend server is unreachable. Please start the server to send Gmail OTP.');
            },

            async verifyOtp(identifier, otp) {
                const res = await apiRequest('/auth/verify-otp', 'POST', { identifier, otp });
                if (res) return res;
                throw new Error('Backend server is unreachable. Unable to verify Gmail OTP.');
            },

            async resetPassword(identifier, newPassword, resetToken = null) {
                const res = await apiRequest('/auth/reset-password', 'POST', { identifier, newPassword, resetToken });
                if (res) return res;
                throw new Error('Backend server is unreachable. Unable to update password.');
            },

            checkAuth(requiredRoles = []) {
                const isLoggedIn = localStorage.getItem('inframat_logged_in') === 'true';
                const userRole = localStorage.getItem('userRole') || 'User';
                if (!isLoggedIn) {
                    return { authorized: false, reason: 'unauthenticated' };
                }
                if (requiredRoles.length > 0 && !requiredRoles.includes(userRole) && userRole !== 'Admin') {
                    return { authorized: false, reason: 'unauthorized', userRole };
                }
                return { authorized: true, userRole };
            },

            requireAuth(requiredRoles = [], redirectUrl = '/login') {
                const auth = this.checkAuth(requiredRoles);
                if (!auth.authorized) {
                    alert(auth.reason === 'unauthenticated' 
                        ? 'Please log in to access this portal.' 
                        : `Access Denied: Your role (${auth.userRole}) is not authorized for this section.`);
                    window.location.href = redirectUrl;
                    return false;
                }
                return true;
            }
        },

        // 3. Customers
        customers: {
            async getAll() {
                const res = await apiRequest('/customers');
                if (res && res.data) return res.data;
                return getLocalState().customers || [];
            },
            async add(data) {
                const res = await apiRequest('/customers', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newCust = { id: (state.customers?.length || 0) + 1, ...data };
                state.customers = state.customers || [];
                state.customers.push(newCust);
                saveLocalState(state);
                return { success: true, id: newCust.id };
            },
            async delete(id) {
                const res = await apiRequest(`/customers/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.customers = (state.customers || []).filter(c => c.id != id);
                saveLocalState(state);
                return { success: true };
            },
            async update(id, data) {
                const res = await apiRequest(`/customers/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.customers || []).findIndex(c => c.id == id);
                if (idx !== -1) {
                    state.customers[idx] = { ...state.customers[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            }
        },

        // Suppliers
        suppliers: {
            async getAll() {
                const res = await apiRequest('/suppliers');
                if (res && res.data) return res.data;
                return getLocalState().suppliers || [];
            },
            async add(data) {
                const res = await apiRequest('/suppliers', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newSup = { id: (state.suppliers?.length || 0) + 1, ...data };
                state.suppliers = state.suppliers || [];
                state.suppliers.push(newSup);
                saveLocalState(state);
                return { success: true, id: newSup.id };
            },
            async delete(id) {
                const res = await apiRequest(`/suppliers/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.suppliers = (state.suppliers || []).filter(s => s.id != id);
                saveLocalState(state);
                return { success: true };
            },
            async update(id, data) {
                const res = await apiRequest(`/suppliers/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.suppliers || []).findIndex(s => s.id == id);
                if (idx !== -1) {
                    state.suppliers[idx] = { ...state.suppliers[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            }
        },

        // 4. Orders
        orders: {
            async getAll() {
                const res = await apiRequest('/orders');
                if (res && res.data) return res.data;
                return getLocalState().orders || [];
            },
            async create(data) {
                const res = await apiRequest('/orders', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newOrder = {
                    id: (state.orders?.length || 0) + 1,
                    order_no: `ORD-${Date.now().toString().slice(-4)}`,
                    customer: data.customer_name || data.customer,
                    customer_name: data.customer_name || data.customer,
                    mobile: data.customer_mobile || data.mobile,
                    customer_mobile: data.customer_mobile || data.mobile,
                    material: data.material,
                    grade: data.grade || data.material,
                    qty: data.qty,
                    unit: data.unit || 'Cu.M',
                    site_location: data.site_location || '',
                    delivery_date: data.delivery_date || '',
                    delivery_time: data.delivery_time || '',
                    rate_per_unit: data.rate_per_unit || 4200,
                    total_amount: (parseFloat(data.qty) || 0) * (parseFloat(data.rate_per_unit) || 4200),
                    status: data.status || 'Pending',
                    available_stock: 50,
                    is_stock_available: true
                };
                state.orders = state.orders || [];
                state.orders.unshift(newOrder);
                saveLocalState(state);
                return { success: true, id: newOrder.id, orderNo: newOrder.order_no, status: newOrder.status };
            },
            async confirm(id, options = {}) {
                const res = await apiRequest(`/orders/${id}/confirm`, 'POST', options);
                if (res && res.success) return res;
                const state = getLocalState();
                const order = (state.orders || []).find(o => o.id == id);
                if (order) {
                    order.status = 'Confirmed';
                    if (state.finishedStock && state.finishedStock[order.material]) {
                        state.finishedStock[order.material] = Math.max(0, state.finishedStock[order.material] - (parseFloat(order.qty) || 0));
                    }
                    saveLocalState(state);
                }
                return { success: true, status: 'Confirmed' };
            },
            async reject(id, reason = '') {
                const res = await apiRequest(`/orders/${id}/reject`, 'POST', { reason });
                if (res && res.success) return res;
                const state = getLocalState();
                const order = (state.orders || []).find(o => o.id == id);
                if (order) {
                    order.status = 'Rejected';
                    order.rejection_reason = reason || 'Material stock unavailable';
                    saveLocalState(state);
                }
                return { success: true, status: 'Rejected', rejection_reason: reason || 'Material stock unavailable' };
            },
            async checkStock(id) {
                const res = await apiRequest(`/orders/${id}/check-stock`);
                if (res && res.success) return res;
                const state = getLocalState();
                const order = (state.orders || []).find(o => o.id == id);
                const reqQty = order ? (parseFloat(order.qty) || 0) : 0;
                const fs = (state.finishedStock && order) ? (state.finishedStock[order.material] || 0) : 0;
                return {
                    success: true,
                    requestedQty: reqQty,
                    availableStock: fs,
                    isAvailable: fs >= reqQty,
                    deficit: Math.max(0, reqQty - fs)
                };
            },
            async updateStatus(id, status) {
                const res = await apiRequest(`/orders/${id}/status`, 'PUT', { status });
                if (res && res.success) return res;
                const state = getLocalState();
                const order = (state.orders || []).find(o => o.id == id);
                if (order) {
                    order.status = status;
                    saveLocalState(state);
                }
                return { success: true };
            },
            async update(id, data) {
                const res = await apiRequest(`/orders/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.orders || []).findIndex(o => o.id == id);
                if (idx !== -1) {
                    state.orders[idx] = { ...state.orders[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/orders/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.orders = (state.orders || []).filter(o => o.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 5. Materials
        materials: {
            async getAll() {
                const res = await apiRequest('/materials');
                if (res && res.data) return res.data;
                return getLocalState().materials || [];
            },
            async add(data) {
                const res = await apiRequest('/materials', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newMat = { id: (state.materials?.length || 0) + 1, ...data };
                state.materials = state.materials || [];
                state.materials.push(newMat);
                saveLocalState(state);
                return { success: true, id: newMat.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/materials/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.materials || []).findIndex(m => m.id == id);
                if (idx !== -1) {
                    state.materials[idx] = { ...state.materials[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/materials/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.materials = (state.materials || []).filter(m => m.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 6. Inward & Raw Stock
        inward: {
            async getAll() {
                const res = await apiRequest('/raw-inward');
                if (res && res.data) return res.data;
                return getLocalState().inward || [];
            },
            async add(data) {
                const res = await apiRequest('/raw-inward', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newInward = { id: (state.inward?.length || 0) + 1, ...data };
                state.inward = state.inward || [];
                state.inward.push(newInward);
                const stockKey = `${data.material} - ${data.material_type || data.materialType}`;
                state.rawStock = state.rawStock || {};
                state.rawStock[stockKey] = (state.rawStock[stockKey] || 0) + (parseFloat(data.qty) || 0);
                saveLocalState(state);
                return { success: true, id: newInward.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/raw-inward/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.inward || []).findIndex(x => x.id == id);
                if (idx !== -1) {
                    state.inward[idx] = { ...state.inward[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/raw-inward/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.inward = (state.inward || []).filter(x => x.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        rawStock: {
            async getAll() {
                const res = await apiRequest('/raw-stock');
                if (res && res.stockMap) return res.stockMap;
                return getLocalState().rawStock || {};
            }
        },

        // 7. Production & Finished Stock
        production: {
            async getAll() {
                const res = await apiRequest('/production');
                if (res && res.data) return res.data;
                return getLocalState().production || [];
            },
            async add(data) {
                const res = await apiRequest('/production', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newProd = { id: (state.production?.length || 0) + 1, ...data };
                state.production = state.production || [];
                state.production.push(newProd);
                state.finishedStock = state.finishedStock || {};
                state.finishedStock[data.material_grade || data.material] = (state.finishedStock[data.material_grade || data.material] || 0) + (parseFloat(data.qty) || 0);
                saveLocalState(state);
                return { success: true, id: newProd.id };
            },
            async delete(id) {
                const res = await apiRequest(`/production/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.production = (state.production || []).filter(p => p.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        finishedStock: {
            async getAll() {
                const res = await apiRequest('/finished-stock');
                if (res && res.stockMap) return res.stockMap;
                return getLocalState().finishedStock || {};
            }
        },

        // 8. Vehicles
        vehicles: {
            async getAll() {
                const res = await apiRequest('/vehicles');
                if (res && res.data) return res.data;
                return getLocalState().vehicles || [];
            },
            async add(data) {
                const res = await apiRequest('/vehicles', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newV = { id: (state.vehicles?.length || 0) + 1, ...data, available: true };
                state.vehicles = state.vehicles || [];
                state.vehicles.push(newV);
                saveLocalState(state);
                return { success: true, id: newV.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/vehicles/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.vehicles || []).findIndex(v => v.id == id);
                if (idx !== -1) {
                    state.vehicles[idx] = { ...state.vehicles[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/vehicles/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.vehicles = (state.vehicles || []).filter(v => v.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 9. Trips
        trips: {
            async getAll() {
                const res = await apiRequest('/trips');
                if (res && res.data) return res.data;
                return getLocalState().trips || [];
            },
            async add(data) {
                const res = await apiRequest('/trips', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newTrip = { id: (state.trips?.length || 0) + 1, trip_no: `TRP-${Date.now().toString().slice(-3)}`, ...data, status: 'Dispatched' };
                state.trips = state.trips || [];
                state.trips.push(newTrip);
                saveLocalState(state);
                return { success: true, id: newTrip.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/trips/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.trips || []).findIndex(t => t.id == id);
                if (idx !== -1) {
                    state.trips[idx] = { ...state.trips[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async updateMilestone(id, status) {
                const res = await apiRequest(`/trips/${id}/milestone`, 'PUT', { status });
                if (res && res.success) return res;
                const state = getLocalState();
                const trip = (state.trips || []).find(t => t.id == id);
                if (trip) {
                    trip.status = status;
                    saveLocalState(state);
                }
                return { success: true };
            },
            async complete(id, data = {}) {
                const res = await apiRequest(`/trips/${id}/complete`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const trip = (state.trips || []).find(t => t.id == id);
                if (trip) {
                    trip.status = 'Completed';
                    if (data.proof_image_url) trip.proof_image_url = data.proof_image_url;
                    if (data.notes) trip.notes = data.notes;
                    if (data.slip_no) trip.slip_no = data.slip_no;
                    if (data.receiver_name) trip.receiver_name = data.receiver_name;
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/trips/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.trips = (state.trips || []).filter(t => t.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 10. Diesel / Fuel
        diesel: {
            async getAll() {
                const res = await apiRequest('/diesel-logs');
                if (res && res.data) return res.data;
                return getLocalState().diesel || [];
            },
            async add(data) {
                const res = await apiRequest('/diesel-logs', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newDsl = { id: (state.diesel?.length || 0) + 1, ...data };
                state.diesel = state.diesel || [];
                state.diesel.push(newDsl);
                saveLocalState(state);
                return { success: true, id: newDsl.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/diesel-logs/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.diesel || []).findIndex(d => d.id == id);
                if (idx !== -1) {
                    state.diesel[idx] = { ...state.diesel[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/diesel-logs/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.diesel = (state.diesel || []).filter(d => d.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 11. Payments & Finance
        payments: {
            async getAll() {
                const res = await apiRequest('/payments');
                if (res && res.data) return res.data;
                return getLocalState().payments || [];
            },
            async add(data) {
                const res = await apiRequest('/payments', 'POST', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const newPay = { id: (state.payments?.length || 0) + 1, payment_no: `PAY-${Date.now().toString().slice(-4)}`, ...data };
                state.payments = state.payments || [];
                state.payments.push(newPay);
                saveLocalState(state);
                return { success: true, id: newPay.id };
            },
            async update(id, data) {
                const res = await apiRequest(`/payments/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.payments || []).findIndex(p => p.id == id);
                if (idx !== -1) {
                    state.payments[idx] = { ...state.payments[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/payments/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.payments = (state.payments || []).filter(p => p.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 12. Users (Admin Management)
        users: {
            async getAll() {
                const res = await apiRequest('/users');
                if (res && res.data) return res.data;
                return getLocalState().users || [];
            },
            async update(id, data) {
                const res = await apiRequest(`/users/${id}`, 'PUT', data);
                if (res && res.success) return res;
                const state = getLocalState();
                const idx = (state.users || []).findIndex(u => u.id == id);
                if (idx !== -1) {
                    state.users[idx] = { ...state.users[idx], ...data };
                    saveLocalState(state);
                }
                return { success: true };
            },
            async delete(id) {
                const res = await apiRequest(`/users/${id}`, 'DELETE');
                if (res && res.success) return res;
                const state = getLocalState();
                state.users = (state.users || []).filter(u => u.id != id);
                saveLocalState(state);
                return { success: true };
            }
        },

        // 13. Drivers Live Tracking
        drivers: {
            async getLive() {
                const res = await apiRequest('/drivers/live');
                if (res && res.data) return res.data;
                const state = getLocalState();
                const drivers = (state.users || []).filter(u => u.role === 'Driver');
                return drivers.map(d => ({
                    id: d.id,
                    name: d.full_name || d.name,
                    mobile: d.mobile,
                    status: 'Offline',
                    vehicle: 'Not assigned',
                    active_trips: 0,
                    completed_trips: 0
                }));
            },
            async heartbeat(driverData) {
                return await apiRequest('/driver/heartbeat', 'POST', driverData);
            }
        },

        // Full State fetch
        async getFullState() {
            const res = await apiRequest('/state/full');
            if (res && res.state) return res.state;
            return getLocalState();
        },

        // 15. Real-Time Server-Sent Events (SSE) Engine
        realtime: {
            eventSource: null,
            listeners: {},
            connected: false,

            connect() {
                if (this.eventSource) return;
                try {
                    const apiBase = (window.location.protocol.startsWith('http')) ? window.location.origin : 'http://localhost:3000';
                    this.eventSource = new EventSource(`${apiBase}/api/realtime/events`);

                    this.eventSource.addEventListener('connected', (e) => {
                        this.connected = true;
                        console.log('⚡ [Real-Time Live SSE Stream Connected]', e.data);
                    });

                    const standardEvents = ['order_created', 'order_confirmed', 'order_rejected', 'driver_heartbeat', 'trip_updated', 'db_mutation'];
                    standardEvents.forEach(evt => {
                        this.eventSource.addEventListener(evt, (e) => {
                            try {
                                const data = JSON.parse(e.data);
                                this.emit(evt, data);
                            } catch (err) {
                                console.warn('Real-time parse err:', err);
                            }
                        });
                    });

                    this.eventSource.onerror = (err) => {
                        this.connected = false;
                        if (this.eventSource && this.eventSource.readyState === EventSource.CLOSED) {
                            this.eventSource = null;
                            setTimeout(() => this.connect(), 4000);
                        }
                    };
                } catch (e) {
                    console.warn('Realtime SSE fallback active:', e.message);
                }
            },

            on(event, handler) {
                if (!this.listeners[event]) this.listeners[event] = [];
                this.listeners[event].push(handler);
                if (!this.eventSource) this.connect();
            },

            emit(event, data) {
                const handlers = this.listeners[event] || [];
                handlers.forEach(h => {
                    try { h(data); } catch (e) { console.error('Real-time listener err:', e); }
                });
            },

            playChime(type = 'success') {
                try {
                    const AudioCtx = window.AudioContext || window.webkitAudioContext;
                    if (!AudioCtx) return;
                    const ctx = new AudioCtx();
                    const osc = ctx.createOscillator();
                    const gain = ctx.createGain();
                    
                    if (type === 'new_order') {
                        osc.frequency.setValueAtTime(523.25, ctx.currentTime);
                        osc.frequency.setValueAtTime(659.25, ctx.currentTime + 0.1);
                        osc.frequency.setValueAtTime(783.99, ctx.currentTime + 0.2);
                    } else if (type === 'approved') {
                        osc.frequency.setValueAtTime(440, ctx.currentTime);
                        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.15);
                    } else if (type === 'rejected') {
                        osc.frequency.setValueAtTime(300, ctx.currentTime);
                        osc.frequency.setValueAtTime(200, ctx.currentTime + 0.18);
                    } else {
                        osc.frequency.setValueAtTime(587.33, ctx.currentTime);
                        osc.frequency.setValueAtTime(880, ctx.currentTime + 0.12);
                    }
                    gain.gain.setValueAtTime(0.25, ctx.currentTime);
                    gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.45);
                    osc.connect(gain);
                    gain.connect(ctx.destination);
                    osc.start();
                    osc.stop(ctx.currentTime + 0.45);
                } catch (e) {}
            }
        }
    };

    // UI Connection Badge Helper
    function updateConnectionBadge(connected) {
        let badge = document.getElementById('inframat-db-status-badge');
        if (!badge) {
            badge = document.createElement('div');
            badge.id = 'inframat-db-status-badge';
            badge.style.position = 'fixed';
            badge.style.bottom = '12px';
            badge.style.right = '12px';
            badge.style.zIndex = '9999';
            badge.style.padding = '6px 12px';
            badge.style.borderRadius = '20px';
            badge.style.fontSize = '11px';
            badge.style.fontWeight = 'bold';
            badge.style.display = 'flex';
            badge.style.alignItems = 'center';
            badge.style.gap = '6px';
            badge.style.boxShadow = '0 4px 12px rgba(0,0,0,0.4)';
            badge.style.cursor = 'pointer';
            badge.style.transition = 'all 0.3s ease';
            badge.title = 'Click to view Database status';
            badge.onclick = () => showDbInfoModal();
            document.body.appendChild(badge);
        }

        if (connected) {
            badge.style.backgroundColor = '#064e3b';
            badge.style.color = '#34d399';
            badge.style.border = '1px solid #059669';
            badge.innerHTML = `<span style="width:8px;height:8px;background:#34d399;border-radius:50%;display:inline-block;"></span> ⚡ DB: Connected (${activeEngineName.includes('MySQL') ? 'MySQL' : 'SQLite'})`;
        } else {
            badge.style.backgroundColor = '#451a03';
            badge.style.color = '#fbbf24';
            badge.style.border = '1px solid #b45309';
            badge.innerHTML = '<span style="width:8px;height:8px;background:#fbbf24;border-radius:50%;display:inline-block;"></span> 💾 DB: Local Active (Ready)';
        }
    }

    // DB Info Modal
    function showDbInfoModal() {
        const existing = document.getElementById('db-info-modal-backdrop');
        if (existing) existing.remove();

        const modal = document.createElement('div');
        modal.id = 'db-info-modal-backdrop';
        modal.style.position = 'fixed';
        modal.style.inset = '0';
        modal.style.backgroundColor = 'rgba(0,0,0,0.7)';
        modal.style.backdropFilter = 'blur(4px)';
        modal.style.zIndex = '10000';
        modal.style.display = 'flex';
        modal.style.alignItems = 'center';
        modal.style.justifyContent = 'center';
        modal.style.padding = '20px';

        modal.innerHTML = `
            <div style="background:#171d30;border:1px solid #232b45;border-radius:16px;max-width:520px;width:100%;padding:24px;color:#f8fafc;font-family:sans-serif;box-shadow:0 25px 50px -12px rgba(0,0,0,0.5);">
                <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:16px;border-bottom:1px solid #232b45;padding-bottom:12px;">
                    <div style="display:flex;align-items:center;gap:10px;">
                        <span style="font-size:22px;">🗄️</span>
                        <div>
                            <h3 style="font-size:16px;font-weight:bold;margin:0;color:#f5b800;">InfraMat Database Manager</h3>
                            <span style="font-size:11px;color:#94a3b8;">Unified Enterprise Database &amp; REST Data Engine</span>
                        </div>
                    </div>
                    <button onclick="document.getElementById('db-info-modal-backdrop').remove()" style="background:transparent;border:none;color:#94a3b8;font-size:20px;cursor:pointer;">&times;</button>
                </div>
                
                <div style="margin-bottom:16px;background:#0b0f19;padding:14px;border-radius:10px;border:1px solid #232b45;font-size:12px;line-height:1.6;">
                    <p style="margin:0 0 6px 0;"><strong>Active Engine:</strong> <span style="color:#34d399;font-weight:bold;">${activeEngineName}</span></p>
                    <p style="margin:0 0 6px 0;"><strong>Database File:</strong> <code style="color:#f5b800;">database/inframat.db</code></p>
                    <p style="margin:0 0 6px 0;"><strong>HeidiSQL / MySQL Schema:</strong> <code style="color:#f5b800;">database.sql</code></p>
                    <p style="margin:0 0 6px 0;"><strong>Server Connection:</strong> <span style="color:${isServerConnected ? '#34d399' : '#fbbf24'};font-weight:bold;">${isServerConnected ? '🟢 Live Connected (http://localhost:3000)' : '🟡 Local Active Storage (Sync ready)'}</span></p>
                    <p style="margin:0;"><strong>Tables:</strong> users, customers, suppliers, materials, raw_inward, raw_stock, orders, production, finished_stock, vehicles, trips, diesel_logs, payments</p>
                </div>

                <div style="display:flex;justify-content:flex-end;gap:10px;">
                    <button onclick="window.InfraMatDB.checkHealth().then(r => alert('DB Status: ' + JSON.stringify(r, null, 2)))" style="background:#232b45;border:1px solid #334155;color:#f8fafc;padding:8px 14px;border-radius:8px;font-size:12px;font-weight:600;cursor:pointer;">⚡ Test Ping</button>
                    <button onclick="document.getElementById('db-info-modal-backdrop').remove()" style="background:#f5b800;border:none;color:#0b0f19;padding:8px 16px;border-radius:8px;font-size:12px;font-weight:bold;cursor:pointer;">Done</button>
                </div>
            </div>
        `;

        modal.onclick = (e) => {
            if (e.target === modal) modal.remove();
        };

        document.body.appendChild(modal);
    }

    // Auto health-check & real-time connection on page load
    window.addEventListener('DOMContentLoaded', () => {
        setTimeout(() => {
            DB.checkHealth();
            if (DB.realtime) DB.realtime.connect();
        }, 300);
    });

    // Expose to window
    window.InfraMatDB = DB;
    window.DB = DB;

})(window);
