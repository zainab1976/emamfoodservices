// Express server for Emam Food Distribution.
// Serves the website and the order/contact API on the same origin.
// Run from the project: node backend/server.js

const path = require('path');
require('dotenv').config({ path: path.join(__dirname, '.env') });

const express = require('express');
const cors = require('cors');
const rateLimit = require('express-rate-limit');
const { Resend } = require('resend');

const app = express();
const PORT = process.env.PORT || 3000;
const SITE_ROOT = path.join(__dirname, '..');

app.set('trust proxy', 1);

const allowedOrigins = (process.env.CORS_ORIGIN || '')
    .split(',')
    .map((origin) => origin.trim())
    .filter(Boolean);

app.use(cors({
    origin: allowedOrigins.length > 0 ? allowedOrigins : true,
    methods: ['GET', 'POST', 'PATCH', 'OPTIONS'],
    allowedHeaders: ['Content-Type', 'Accept']
}));
app.use(express.json({ limit: '100kb' }));

const contactLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: 5,
    standardHeaders: true,
    legacyHeaders: false,
    handler: (req, res) => {
        res.status(429).json({
            success: false,
            error: 'Too many messages. Please wait a few minutes and try again, or call the order line.'
        });
    }
});

let orders = [];

function toSingleLine(value) {
    return String(value || '')
        .replace(/<[^>]*>/g, '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function toHeaderValue(value) {
    return String(value || '')
        .replace(/[\u0000-\u001F\u007F]/g, ' ')
        .replace(/\s+/g, ' ')
        .trim();
}

function toPlainText(value) {
    return String(value || '')
        .replace(/<[^>]*>/g, '')
        .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
        .trim();
}

function escapeHtml(value) {
    return String(value)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#39;');
}

function isValidEmail(email) {
    return /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/i.test(email) && email.length <= 254;
}

function headerHasEmail(value) {
    return /[^\s<>"',;]+@[^\s<>"',;]+\.[^\s<>"',;]{2,}/.test(value);
}

function redactSecrets(value) {
    return String(value || '').replace(/re_[A-Za-z0-9_]+/g, '[redacted]');
}

function validateContact(body) {
    const name = toSingleLine(body.name);
    const email = toSingleLine(body.email).toLowerCase();
    const phone = toSingleLine(body.phone);
    const message = toPlainText(body.message);
    const honeypot = toSingleLine(body.companyWebsite);

    if (honeypot) {
        return { spam: true };
    }
    if (!name) {
        return { error: 'Please enter your name.' };
    }
    if (name.length > 100) {
        return { error: 'Please enter a name of 100 characters or fewer.' };
    }
    if (!isValidEmail(email)) {
        return { error: 'Please enter a valid email address.' };
    }

    const phoneDigits = phone.replace(/\D/g, '');
    if (!/^[0-9+\-().\s]+$/.test(phone) || phoneDigits.length < 7 || phoneDigits.length > 15) {
        return { error: 'Please enter a valid phone number.' };
    }
    if (!message) {
        return { error: 'Please enter your message.' };
    }
    if (message.length > 4000) {
        return { error: 'Please enter a message of 4000 characters or fewer.' };
    }
    if ((message.match(/https?:\/\/|www\./gi) || []).length > 3) {
        return { error: 'Please shorten your message and remove extra links.' };
    }

    return { value: { name, email, phone, message } };
}

function buildEnquiryEmail(enquiry, submittedAt) {
    const formatted = new Intl.DateTimeFormat('en-GB', {
        dateStyle: 'full',
        timeStyle: 'long',
        timeZone: 'Europe/London'
    }).format(submittedAt);

    const text = [
        'New enquiry from the Emam Food Distribution website',
        '',
        `Name: ${enquiry.name}`,
        `Email: ${enquiry.email}`,
        `Phone: ${enquiry.phone}`,
        `Submitted: ${formatted}`,
        '',
        'Message:',
        enquiry.message
    ].join('\n');

    const html = `
        <h2>New website enquiry</h2>
        <p><strong>Name:</strong> ${escapeHtml(enquiry.name)}</p>
        <p><strong>Email:</strong> ${escapeHtml(enquiry.email)}</p>
        <p><strong>Phone:</strong> ${escapeHtml(enquiry.phone)}</p>
        <p><strong>Submitted:</strong> ${escapeHtml(formatted)}</p>
        <p><strong>Message:</strong></p>
        <p>${escapeHtml(enquiry.message).replace(/\n/g, '<br>')}</p>
    `;

    return { text, html };
}

app.get('/api/health', (req, res) => {
    res.json({ status: 'ok', message: 'Server is running' });
});

app.post('/api/contact', contactLimiter, async (req, res) => {
    try {
        const result = validateContact(req.body || {});

        if (result.spam) {
            return res.status(400).json({
                success: false,
                error: 'We could not send your message. Please try again, or call the order line.'
            });
        }
        if (result.error) {
            return res.status(400).json({ success: false, error: result.error });
        }

        const apiKey = toHeaderValue(process.env.RESEND_API_KEY);
        const toEmail = toHeaderValue(process.env.CONTACT_TO_EMAIL);
        const fromEmail = toHeaderValue(process.env.CONTACT_FROM_EMAIL) || 'Emam Food Distribution <onboarding@resend.dev>';
        const keyIsConfigured = apiKey.startsWith('re_') && apiKey.length > 8;
        const localTesting = process.env.NODE_ENV !== 'production';

        if (!keyIsConfigured || !isValidEmail(toEmail) || !headerHasEmail(fromEmail)) {
            console.error('Contact email is not configured. Check RESEND_API_KEY, CONTACT_TO_EMAIL, and CONTACT_FROM_EMAIL.');
            return res.status(503).json({
                success: false,
                error: localTesting
                    ? 'Email is not configured. Add RESEND_API_KEY to backend/.env and restart the server.'
                    : 'The contact form is not available right now. Please call the order line.'
            });
        }

        const submittedAt = new Date();
        const enquiry = result.value;
        const emailContent = buildEnquiryEmail(enquiry, submittedAt);
        const resend = new Resend(apiKey);
        const sendEnquiry = (recipient) => resend.emails.send({
            from: fromEmail,
            to: recipient,
            replyTo: enquiry.email,
            subject: 'New Customer Enquiry - Emam Food Distribution',
            text: emailContent.text,
            html: emailContent.html
        });

        let { data, error } = await sendEnquiry(toEmail);
        const accountInbox = error && error.message
            ? error.message.match(/only send testing emails to your own email address \(([^)\s]+@[^)\s]+)\)/i)
            : null;
        if (accountInbox && isValidEmail(accountInbox[1]) && accountInbox[1].toLowerCase() !== toEmail.toLowerCase()) {
            console.error('Resend test sender cannot reach the company inbox yet. Delivering to the Resend account inbox.');
            ({ data, error } = await sendEnquiry(accountInbox[1]));
        }

        if (error || !data || !data.id) {
            const detail = redactSecrets(error && error.message ? error.message : 'Resend did not return a delivery id.');
            console.error(`Resend rejected a contact enquiry: ${detail}`);
            return res.status(502).json({
                success: false,
                error: 'We could not send your message. Please try again, or call the order line.'
            });
        }

        console.log(`Resend accepted contact enquiry ${data.id} at ${submittedAt.toISOString()}`);
        return res.json({
            success: true,
            message: 'Thank you. Your message has been sent. We will get back to you soon.'
        });
    } catch (error) {
        console.error(`Contact enquiry failed: ${redactSecrets(error && error.message ? error.message : error)}`);
        return res.status(500).json({
            success: false,
            error: 'We could not send your message. Please try again, or call the order line.'
        });
    }
});

app.post('/api/orders', (req, res) => {
    try {
        const { customerInfo, items, totalItems } = req.body;

        if (!items || items.length === 0) {
            return res.status(400).json({ error: 'Cart is empty' });
        }

        const order = {
            id: Date.now().toString(),
            customerInfo: customerInfo || {},
            items: items,
            totalItems: totalItems || items.reduce((sum, item) => sum + item.quantity, 0),
            status: 'pending',
            createdAt: new Date().toISOString()
        };

        orders.push(order);
        console.log('New order received:', order.id);

        res.json({
            success: true,
            message: 'Order received successfully',
            orderId: order.id
        });
    } catch (error) {
        console.error('Error processing order:', error);
        res.status(500).json({ error: 'Internal server error' });
    }
});

app.get('/api/orders', (req, res) => {
    res.json({ orders: orders });
});

app.get('/api/orders/:id', (req, res) => {
    const order = orders.find((item) => item.id === req.params.id);
    if (!order) {
        return res.status(404).json({ error: 'Order not found' });
    }
    res.json({ order });
});

app.patch('/api/orders/:id/status', (req, res) => {
    const { status } = req.body;
    const order = orders.find((item) => item.id === req.params.id);
    if (!order) {
        return res.status(404).json({ error: 'Order not found' });
    }
    order.status = status;
    res.json({ success: true, order });
});

app.use((req, res, next) => {
    let requestPath = req.path;
    try {
        requestPath = decodeURIComponent(req.path);
    } catch (error) {
        return res.status(400).end();
    }
    const lowered = requestPath.toLowerCase();
    if (
        lowered === '/backend' ||
        lowered.startsWith('/backend/') ||
        lowered === '/node_modules' ||
        lowered.startsWith('/node_modules/') ||
        lowered.startsWith('/.git') ||
        lowered.includes('.env')
    ) {
        return res.status(404).end();
    }
    next();
});

app.use(express.static(SITE_ROOT, { dotfiles: 'deny' }));

app.use((error, req, res, next) => {
    if (error instanceof SyntaxError && error.status === 400 && 'body' in error) {
        return res.status(400).json({ success: false, error: 'Invalid request.' });
    }
    console.error(error);
    res.status(500).json({ success: false, error: 'Something went wrong. Please try again.' });
});

const apiKey = toHeaderValue(process.env.RESEND_API_KEY);
const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Server running on http://localhost:${PORT}`);
    console.log(`Contact recipient configured: ${isValidEmail(toHeaderValue(process.env.CONTACT_TO_EMAIL)) ? 'yes' : 'no'}`);
    console.log(`Resend API key: ${apiKey.startsWith('re_') && apiKey.length > 8 ? 'configured' : 'missing'}`);
});

module.exports = { app, server };
