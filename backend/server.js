import express from 'express';
import cors from 'cors';
import mysql from 'mysql2/promise';
import bcrypt from 'bcryptjs';
import jwt from 'jsonwebtoken';
import dotenv from 'dotenv';
import authMiddleware from './authMiddleware.js';

// --- CONFIGURATION ---
dotenv.config();
const app = express();
const PORT = process.env.PORT || 3000;

// --- MIDDLEWARE ---
app.use(cors()); // Allows your frontend to connect to this backend
app.use(express.json()); // Parses incoming JSON request bodies

// --- DATABASE CONNECTION ---
const pool = mysql.createPool({
    host: process.env.DB_HOST,
    user: process.env.DB_USER,
    password: process.env.DB_PASSWORD,
    database: process.env.DB_NAME,
    waitForConnections: true,
    connectionLimit: 10,
    queueLimit: 0
});

// --- API ROUTES ---

// ## SIGNUP ROUTE ##
app.post('/api/auth/signup', async (req, res) => {
    try {
        const { email, password } = req.body;

        // 1. Validate input
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required.' });
        }

        // 2. Check if user already exists
        const [users] = await pool.query('SELECT id FROM users WHERE email = ?', [email]);
        if (users.length > 0) {
            return res.status(409).json({ message: 'Email is already in use.' });
        }

        // 3. Hash the password
        const salt = await bcrypt.genSalt(10);
        const passwordHash = await bcrypt.hash(password, salt);

        // 4. Insert the new user into the database
        await pool.query('INSERT INTO users (email, password_hash) VALUES (?, ?)', [email, passwordHash]);

        res.status(201).json({ message: 'User created successfully.' });

    } catch (error) {
        console.error('Signup error:', error);
        res.status(500).json({ message: 'Server error during signup.' });
    }
});


// ## LOGIN ROUTE ##
app.post('/api/auth/login', async (req, res) => {
    try {
        const { email, password } = req.body;

        // 1. Validate input
        if (!email || !password) {
            return res.status(400).json({ message: 'Email and password are required.' });
        }

        // 2. Find the user in the database
        const [users] = await pool.query('SELECT * FROM users WHERE email = ?', [email]);
        if (users.length === 0) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }
        const user = users[0];

        // 3. Compare the provided password with the stored hash
        const isMatch = await bcrypt.compare(password, user.password_hash);
        if (!isMatch) {
            return res.status(401).json({ message: 'Invalid credentials.' });
        }

        // 4. Create a JSON Web Token (JWT)
        const payload = { userId: user.id };
        const token = jwt.sign(
            payload,
            process.env.JWT_SECRET,
            { expiresIn: '1h' } // Token expires in 1 hour
        );

        res.json({ token });

    } catch (error) {
        console.error('Login error:', error);
        res.status(500).json({ message: 'Server error during login.' });
    }
});

// ## EXPENSE ROUTES (PROTECTED) ##
// Note: We pass 'authMiddleware' to each route to protect it.

// GET all expenses for the logged-in user
app.get('/api/expenses', authMiddleware, async (req, res) => {
    try {
        const [expenses] = await pool.query(
            'SELECT * FROM expenses WHERE user_id = ? ORDER BY date DESC', 
            [req.userId]
        );
        res.json(expenses);
    } catch (error) {
        console.error('Error fetching expenses:', error);
        res.status(500).json({ message: 'Server error.' });
    }
});

// POST a new expense
app.post('/api/expenses', authMiddleware, async (req, res) => {
    try {
        const { description, amount, date, category, source } = req.body;
        
        // Basic validation
        if (!description || !amount || !date || !category || !source) {
            return res.status(400).json({ message: 'All fields are required.' });
        }

        const [result] = await pool.query(
            'INSERT INTO expenses (user_id, description, amount, date, category, source) VALUES (?, ?, ?, ?, ?, ?)',
            [req.userId, description, amount, date, category, source]
        );
        
        const newExpense = {
            id: result.insertId,
            user_id: req.userId,
            description, amount, date, category, source
        };

        res.status(201).json(newExpense);
    } catch (error) {
        console.error('Error adding expense:', error);
        res.status(500).json({ message: 'Server error.' });
    }
});

// DELETE an expense
app.delete('/api/expenses/:id', authMiddleware, async (req, res) => {
    try {
        const expenseId = req.params.id;
        
        // The WHERE clause ensures a user can ONLY delete their own expenses
        const [result] = await pool.query(
            'DELETE FROM expenses WHERE id = ? AND user_id = ?', 
            [expenseId, req.userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Expense not found or you do not have permission to delete it.' });
        }

        res.status(200).json({ message: 'Expense deleted successfully.' });
    } catch (error) {
        console.error('Error deleting expense:', error);
        res.status(500).json({ message: 'Server error.' });
    }
});

// UPDATE an expense
app.put('/api/expenses/:id', authMiddleware, async (req, res) => {
    try {
        const expenseId = req.params.id;
        const { description, amount, date, category, source } = req.body;

        const [result] = await pool.query(
            'UPDATE expenses SET description = ?, amount = ?, date = ?, category = ?, source = ? WHERE id = ? AND user_id = ?',
            [description, amount, date, category, source, expenseId, req.userId]
        );

        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Expense not found or you do not have permission to update it.' });
        }
        
        res.status(200).json({ message: 'Expense updated successfully.' });

    } catch (error) {
        console.error('Error updating expense:', error);
        res.status(500).json({ message: 'Server error.' });
    }
});

// GET expense report (summary) for a date range
app.get('/api/expenses/report', authMiddleware, async (req, res) => {
    try {
        const { startDate, endDate } = req.query;

        if (!startDate || !endDate) {
            return res.status(400).json({ message: 'Start date and end date are required.' });
        }

        const [expenses] = await pool.query(
            'SELECT * FROM expenses WHERE user_id = ? AND date BETWEEN ? AND ? ORDER BY date ASC',
            [req.userId, startDate, endDate]
        );

        res.json(expenses);
    } catch (error) {
        console.error('Error fetching report data:', error);
        res.status(500).json({ message: 'Server error.' });
    }
});

// ## RECURRING EXPENSE ROUTES (PROTECTED) ##

// GET all recurring expenses for the user
app.get('/api/recurring', authMiddleware, async (req, res) => {
    try {
        const [items] = await pool.query(
            'SELECT * FROM recurring_expenses WHERE user_id = ? ORDER BY description ASC',
            [req.userId]
        );
        res.json(items);
    } catch (error) {
        res.status(500).json({ message: 'Server error fetching recurring expenses.' });
    }
});

// POST a new recurring expense
// Note: The logic for creating a recurring expense is in handleExpenseFormSubmit on the frontend
// We'll add this route now for when we refactor that.
app.post('/api/recurring', authMiddleware, async (req, res) => {
    // Get a dedicated connection from the pool to handle the transaction
    const connection = await pool.getConnection(); 
    
    try {
        const { description, amount, category, source, frequency, start_date } = req.body;

        // Start the transaction
        await connection.beginTransaction(); 

        // 1. Insert the template into the recurring_expenses table
        const [recurringResult] = await connection.query(
            'INSERT INTO recurring_expenses (user_id, description, amount, category, source, frequency, start_date) VALUES (?, ?, ?, ?, ?, ?, ?)',
            [req.userId, description, amount, category, source, frequency, start_date]
        );

        // 2. Insert the first instance into the main expenses table
        await connection.query(
            'INSERT INTO expenses (user_id, description, amount, date, category, source) VALUES (?, ?, ?, ?, ?, ?)',
            [req.userId, description, amount, start_date, category, source]
        );

        // If both inserts were successful, commit the changes
        await connection.commit(); 

        res.status(201).json({ id: recurringResult.insertId, ...req.body });

    } catch (error) {
        // If any error occurred, roll back all changes
        await connection.rollback(); 
        console.error('Error creating recurring expense with transaction:', error);
        res.status(500).json({ message: 'Server error during recurring expense creation.' });
    } finally {
        // ALWAYS release the connection back to the pool
        connection.release(); 
    }
});

// DELETE a recurring expense
app.delete('/api/recurring/:id', authMiddleware, async (req, res) => {
    try {
        const [result] = await pool.query(
            'DELETE FROM recurring_expenses WHERE id = ? AND user_id = ?',
            [req.params.id, req.userId]
        );
        if (result.affectedRows === 0) {
            return res.status(404).json({ message: 'Item not found.' });
        }
        res.status(200).json({ message: 'Recurring expense deleted.' });
    } catch (error) {
        res.status(500).json({ message: 'Server error deleting recurring expense.' });
    }
});

// --- START SERVER ---
app.listen(PORT, () => {
    console.log(`🚀 Server is running on http://localhost:${PORT}`);
});