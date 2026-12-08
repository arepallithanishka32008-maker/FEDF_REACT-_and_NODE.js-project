
require('dotenv').config();

const express = require('express');
const cors = require('cors');
const fs = require('fs/promises');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

const mode = (process.env.DB_MODE || 'json').toLowerCase();

// Database connection
let db;

// Middleware
app.use(cors({
    origin: [
        'http://localhost:5173',
        'http://localhost:5174'
    ]
}));

app.use(express.json());

// JSON file location
const dataFile = path.join(__dirname, 'data', 'students.json');

// Validate student details
function validStudent(student) {
    return (
        Number.isSafeInteger(Number(student.id)) &&
        Number(student.id) > 0 &&
        typeof student.name === 'string' &&
        student.name.trim() !== '' &&
        typeof student.branch === 'string' &&
        student.branch.trim() !== ''
    );
}

// Read JSON data
async function readStudents() {
    const data = await fs.readFile(dataFile, 'utf8');
    return JSON.parse(data);
}

// Write JSON data
async function writeStudents(students) {
    await fs.writeFile(
        dataFile,
        JSON.stringify(students, null, 2)
    );
}

// Home route
app.get('/', (req, res) => {
    res.json({
        message: 'Student Management API is running',
        mode: mode
    });
});

// GET - Retrieve all students
app.get('/students', async (req, res, next) => {
    try {
        if (mode === 'mysql') {
            const [rows] = await db.execute(
                'SELECT * FROM students ORDER BY id'
            );
            return res.json(rows);
        }

        const students = await readStudents();
        res.json(students);

    } catch (error) {
        next(error);
    }
});

// POST - Add a new student
app.post('/students', async (req, res, next) => {
    try {
        const student = req.body;

        if (!validStudent(student)) {
            return res.status(400).json({
                message: 'Invalid student details'
            });
        }

        const newStudent = {
            id: Number(student.id),
            name: student.name.trim(),
            branch: student.branch.trim()
        };

        if (mode === 'mysql') {
            await db.execute(
                'INSERT INTO students (id, name, branch) VALUES (?, ?, ?)',
                [newStudent.id, newStudent.name, newStudent.branch]
            );
        } else {
            const students = await readStudents();

            if (students.some(s => s.id === newStudent.id)) {
                return res.status(409).json({
                    message: 'Student ID already exists'
                });
            }

            students.push(newStudent);
            await writeStudents(students);
        }

        res.status(201).json(newStudent);

    } catch (error) {
        next(error);
    }
});

// PUT - Update student details
app.put('/students/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        const student = {
            ...req.body,
            id: id
        };

        if (!validStudent(student)) {
            return res.status(400).json({
                message: 'Invalid student details'
            });
        }

        const updatedStudent = {
            id: id,
            name: student.name.trim(),
            branch: student.branch.trim()
        };

        if (mode === 'mysql') {
            const [result] = await db.execute(
                'UPDATE students SET name = ?, branch = ? WHERE id = ?',
                [updatedStudent.name, updatedStudent.branch, id]
            );

            if (!result.affectedRows) {
                return res.status(404).json({
                    message: 'Student not found'
                });
            }
        } else {
            const students = await readStudents();

            const index = students.findIndex(s => s.id === id);

            if (index === -1) {
                return res.status(404).json({
                    message: 'Student not found'
                });
            }

            students[index] = updatedStudent;

            await writeStudents(students);
        }

        res.json(updatedStudent);

    } catch (error) {
        next(error);
    }
});

// DELETE - Delete a student
app.delete('/students/:id', async (req, res, next) => {
    try {
        const id = Number(req.params.id);

        if (!Number.isSafeInteger(id) || id < 1) {
            return res.status(400).json({
                message: 'Invalid student ID'
            });
        }

        if (mode === 'mysql') {
            const [result] = await db.execute(
                'DELETE FROM students WHERE id = ?',
                [id]
            );

            if (!result.affectedRows) {
                return res.status(404).json({
                    message: 'Student not found'
                });
            }
        } else {
            const students = await readStudents();

            const remainingStudents = students.filter(
                s => s.id !== id
            );

            if (remainingStudents.length === students.length) {
                return res.status(404).json({
                    message: 'Student not found'
                });
            }

            await writeStudents(remainingStudents);
        }

        res.json({
            message: 'Student deleted successfully'
        });

    } catch (error) {
        next(error);
    }
});

// Error handling
app.use((error, req, res, next) => {
    console.error(error);

    if (error.code === 'ER_DUP_ENTRY') {
        return res.status(409).json({
            message: 'Student ID already exists'
        });
    }

    res.status(500).json({
        message: 'Server error'
    });
});

// Start server
async function startServer() {
    try {
        if (mode === 'mysql') {
            db = require('./db');
            await db.query('SELECT 1');
        }

        app.listen(PORT, () => {
            console.log(`Server running at http://localhost:${PORT}`);
            console.log(`Storage mode: ${mode}`);
        });

    } catch (error) {
        console.error('Database connection failed:', error.message);
    }
}

startServer();
