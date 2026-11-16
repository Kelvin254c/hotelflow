const BASE_URLS = {
  sandbox: 'https://sandbox.safaricom.co.ke',
  production: 'https://api.safaricom.co.ke',
};

const REQUIRED = [
  'MPESA_CONSUMER_KEY',
  'MPESA_CONSUMER_SECRET',
  'MPESA_SHORTCODE',
  'MPESA_PASSKEY',
  'MPESA_CALLBACK_BASE_URL',
  'MPESA_CALLBACK_SECRET',
];

const RESULT_MESSAGES = {
  1: 'The customer has insufficient M-Pesa balance',
  1019: 'The payment request expired',
  1032: 'The customer cancelled the payment',
  1037: 'The customer did not respond in time',
  2001: 'The customer entered a wrong M-Pesa PIN',
};

const env = () => (process.env.MPESA_ENV === 'production' ? 'production' : 'sandbox');
const baseUrl = () => BASE_URLS[env()];

function isConfigured() {
  return (
    REQUIRED.every((k) => process.env[k]) &&
    process.env.MPESA_CALLBACK_BASE_URL.startsWith('https://')
  );
}

// 'stk' = real STK Push, 'manual' = record M-Pesa orders instantly (no Safaricom call)
function mode() {
  if (process.env.MPESA_MODE === 'manual') return 'manual';
  return isConfigured() ? 'stk' : 'manual';
}

// 0712345678, 0112345678, +254712345678, 254712345678 -> 254712345678
function normalizePhone(input) {
  let p = String(input || '').replace(/[\s\-()]/g, '');
  if (p.startsWith('+')) p = p.slice(1);
  if (/^0[17]\d{8}$/.test(p)) p = `254${p.slice(1)}`;
  else if (/^[17]\d{8}$/.test(p)) p = `254${p}`;
  return /^254[17]\d{8}$/.test(p) ? p : null;
}

function describeResult(code, desc) {
  return RESULT_MESSAGES[code] || desc || `Payment failed (code ${code})`;
}

// Timestamp in Nairobi time, format YYYYMMDDHHmmss
function timestamp() {
  const d = new Date(Date.now() + 3 * 60 * 60 * 1000);
  return d.toISOString().replace(/[-:T]/g, '').slice(0, 14);
}

function password(ts) {
  return Buffer.from(
    `${process.env.MPESA_SHORTCODE}${process.env.MPESA_PASSKEY}${ts}`
  ).toString('base64');
}

function callbackUrl() {
  const base = process.env.MPESA_CALLBACK_BASE_URL.replace(/\/+$/, '');
  return `${base}/api/mpesa/callback/${process.env.MPESA_CALLBACK_SECRET}`;
}

// Access tokens last about an hour, so keep one in memory
let cached = { token: null, expires: 0 };

async function getToken() {
  if (cached.token && Date.now() < cached.expires) return cached.token;

  const auth = Buffer.from(
    `${process.env.MPESA_CONSUMER_KEY}:${process.env.MPESA_CONSUMER_SECRET}`
  ).toString('base64');

  const res = await fetch(`${baseUrl()}/oauth/v1/generate?grant_type=client_credentials`, {
    headers: { Authorization: `Basic ${auth}` },
    signal: AbortSignal.timeout(20000),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // not JSON
  }
  if (!res.ok || !data || !data.access_token) {
    throw new Error('M-Pesa login failed. Check the consumer key and secret.');
  }

  const seconds = Number(data.expires_in) || 3000;
  cached = { token: data.access_token, expires: Date.now() + (seconds - 60) * 1000 };
  return cached.token;
}

async function darajaPost(path, body, retry = true) {
  const token = await getToken();
  const res = await fetch(`${baseUrl()}${path}`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(20000),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    // not JSON
  }

  if (res.status === 401 && retry) {
    cached = { token: null, expires: 0 };
    return darajaPost(path, body, false);
  }
  return { status: res.status, data };
}

// Send the payment prompt to the customer's phone
async function stkPush({ phone, amount, orderId }) {
  const ts = timestamp();
  const shortcode = process.env.MPESA_SHORTCODE;

  const { status, data } = await darajaPost('/mpesa/stkpush/v1/processrequest', {
    BusinessShortCode: shortcode,
    Password: password(ts),
    Timestamp: ts,
    // Use CustomerBuyGoodsOnline if your business has a Till number
    TransactionType: process.env.MPESA_TRANSACTION_TYPE || 'CustomerPayBillOnline',
    Amount: Math.round(amount),
    PartyA: phone,
    PartyB: process.env.MPESA_PARTY_B || shortcode,
    PhoneNumber: phone,
    CallBackURL: callbackUrl(),
    AccountReference: `HF${orderId}`,
    TransactionDesc: `Order ${orderId}`,
  });

  if (status !== 200 || !data || String(data.ResponseCode) !== '0') {
    const reason =
      (data && (data.errorMessage || data.CustomerMessage || data.ResponseDescription)) ||
      `HTTP ${status}`;
    throw new Error(reason);
  }
  return { checkoutRequestId: data.CheckoutRequestID };
}

// Ask Safaricom what happened to a prompt (used when the callback is late or missing)
async function stkQuery(checkoutRequestId) {
  const ts = timestamp();
  const { data } = await darajaPost('/mpesa/stkpushquery/v1/query', {
    BusinessShortCode: process.env.MPESA_SHORTCODE,
    Password: password(ts),
    Timestamp: ts,
    CheckoutRequestID: checkoutRequestId,
  });

  // While the customer is still deciding, Safaricom answers with an error instead
  if (data && data.ResultCode !== undefined && data.ResultCode !== null) {
    const code = Number(data.ResultCode);
    return { done: true, success: code === 0, code, message: data.ResultDesc || '' };
  }
  return { done: false };
}

module.exports = {
  mode,
  env,
  isConfigured,
  normalizePhone,
  describeResult,
  stkPush,
  stkQuery,
};