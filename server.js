const express = require('express');
const path = require('path');
const db = require('./db'); // Make sure db.js exports a mysql2 promise connection

const app = express();
const PORT = 3000;

app.use(express.json());
app.use(express.static(path.join(__dirname, 'public')));

// Root
app.get('/', (req, res) => res.send('Server running'));

// ===== GET ALL LOANS =====
app.get('/loans', async (req, res) => {
  try {
    const [rows] = await db.execute(`
      SELECT *,
      CASE
        WHEN status='Pending' AND created_at <= DATE_SUB(NOW(), INTERVAL 30 DAY)
        THEN 'Overdue'
        ELSE status
      END AS display_status
      FROM loans
      ORDER BY created_at DESC
    `);
    res.json(rows);
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== ADD NEW LOAN =====
app.post('/loans', async (req, res) => {
  const { borrower, amount, interest_rate, duration_months } = req.body;
  if (!borrower || !amount || !interest_rate || !duration_months) {
    return res.status(400).json({ error: 'Missing fields' });
  }

  const returnable = Number(amount) + (Number(amount) * Number(interest_rate)) / 100;

  try {
    await db.execute(
      `INSERT INTO loans
      (borrower, amount, interest_rate, duration_months, returnable, status, created_at)
      VALUES (?, ?, ?, ?, ?, 'Pending', NOW())`,
      [borrower, amount, interest_rate, duration_months, returnable]
    );
    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== MARK LOAN AS PAID =====
app.post('/loans/:id/pay', async (req, res) => {
  const loanId = req.params.id;
  try {
    const [[loan]] = await db.execute(
      'SELECT returnable FROM loans WHERE id=? AND status!="Paid"',
      [loanId]
    );
    if (!loan) return res.status(400).json({ error: 'Loan not found or already paid' });

    await db.execute('UPDATE loans SET status="Paid" WHERE id=?', [loanId]);
    await db.execute('INSERT INTO fund (total_raised) VALUES (?)', [loan.returnable]);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== UNDO PAYMENT =====
app.post('/loans/:id/unpay', async (req, res) => {
  const loanId = req.params.id;
  try {
    const [[loan]] = await db.execute(
      'SELECT returnable FROM loans WHERE id=? AND status="Paid"',
      [loanId]
    );
    if (!loan) return res.status(400).json({ error: 'Loan not paid or not found' });

    await db.execute('UPDATE loans SET status="Pending" WHERE id=?', [loanId]);
    await db.execute('INSERT INTO fund (total_raised) VALUES (?)', [-loan.returnable]);

    res.json({ success: true });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== ARCHIVE ALL LOANS =====
app.post('/loans/clear', async (req, res) => {
  try {
    await db.execute('UPDATE loans SET status="Archived" WHERE status!="Archived"');
    res.json({ success: true, message: 'Loans archived successfully' });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// ===== FUND SUMMARY =====
app.get('/fund', async (req, res) => {
  try {
    const [[fundRow]] = await db.execute(
      'SELECT SUM(total_raised) AS totalRaised FROM fund'
    );
    const [[loanRow]] = await db.execute(
      'SELECT SUM(amount) AS loanedOut, SUM(returnable) AS expectedBack FROM loans WHERE status="Pending"'
    );

    const totalRaised = Number(fundRow.totalRaised) || 0;
    const loanedOut = Number(loanRow.loanedOut) || 0;
    const expectedBack = Number(loanRow.expectedBack) || 0;

    res.json({
      totalRaised,
      availableFund: totalRaised - loanedOut,
      totalReturnable: expectedBack
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

app.listen(PORT, () =>
  console.log(`Server running on http://localhost:${PORT}`)
);
