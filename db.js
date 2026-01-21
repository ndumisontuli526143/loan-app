const mysql = require('mysql2/promise');

const pool = mysql.createPool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'root',
  password: process.env.DB_PASSWORD || 'Phumelele12@',
  database: process.env.DB_NAME || 'loan_system'
});

module.exports = pool;
