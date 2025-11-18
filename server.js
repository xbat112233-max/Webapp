// server.js
const express = require('express');
const fs = require('fs');
const path = require('path');
const cors = require('cors');
const app = express();
const PORT = 3000;

// --- Middleware ---
app.use(cors()); // Allow cross-origin requests
app.use(express.json()); // To parse JSON request bodies
app.use(express.static(path.join(__dirname, 'public'))); // Serve static files from 'public' folder

// --- Path to data files ---
const HISTORY_FILE_PATH = path.join(__dirname, 'history.json');
const RUNNING_INSTRUMENTS_FILE_PATH = path.join(__dirname, 'running_instruments.json');

// --- Helper function to ensure JSON file exists and is valid ---
function ensureJsonFile(filePath, defaultContent = '[]') {
    if (!fs.existsSync(filePath)) {
        console.warn(`File not found: ${filePath}, creating a new one.`);
        fs.writeFileSync(filePath, defaultContent, 'utf8');
    } else {
        // Validate JSON content
        try {
            const data = fs.readFileSync(filePath, 'utf8');
            if (!data.trim()) { // Handle empty file
                fs.writeFileSync(filePath, defaultContent, 'utf8');
                console.warn(`File ${filePath} was empty, re-initialized.`);
            } else {
                JSON.parse(data); // Try parsing to validate
            }
        } catch (error) {
            if (error instanceof SyntaxError) {
                console.error(`Corrupted JSON in ${filePath}: ${error.message}. Re-initializing file.`);
                fs.writeFileSync(filePath, defaultContent, 'utf8'); // Overwrite corrupted file
            } else {
                console.error(`Error validating ${filePath}: ${error.message}`);
                throw error; // Re-throw other errors
            }
        }
    }
}

// --- Helper functions to read/write JSON files with retries for robustness ---
const MAX_FILE_RETRIES = 5;
const RETRY_FILE_DELAY_MS = 50; // milliseconds

function readJsonFile(filePath) {
    ensureJsonFile(filePath); // Ensure file exists and is valid before reading
    for (let i = 0; i < MAX_FILE_RETRIES; i++) {
        try {
            const data = fs.readFileSync(filePath, 'utf8');
            return JSON.parse(data);
        } catch (error) {
            if (error.code === 'EBUSY' || error.code === 'EPERM' || error.code === 'EMFILE' || error.code === 'EAGAIN' || error.code === 'ELOOP') {
                console.warn(`File read error (${error.code}) for ${filePath}, retrying... (${i + 1}/${MAX_FILE_RETRIES})`);
                const start = Date.now();
                while (Date.now() - start < RETRY_FILE_DELAY_MS) {} // Blocking delay
                continue;
            }
            console.error(`Critical error reading ${filePath}: ${error.message}`);
            throw error; // Re-throw if it's a persistent error
        }
    }
    throw new Error(`Failed to read ${filePath} after multiple retries.`);
}

function writeJsonFile(filePath, data) {
    ensureJsonFile(filePath); // Ensure file exists and is valid before writing
    for (let i = 0; i < MAX_FILE_RETRIES; i++) {
        try {
            fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
            return; // Success
        } catch (error) {
            if (error.code === 'EBUSY' || error.code === 'EPERM' || error.code === 'EMFILE' || error.code === 'EAGAIN' || error.code === 'ELOOP') {
                console.warn(`File write error (${error.code}) for ${filePath}, retrying... (${i + 1}/${MAX_FILE_RETRIES})`);
                const start = Date.now();
                while (Date.now() - start < RETRY_FILE_DELAY_MS) {} // Blocking delay
                continue;
            }
            console.error(`Critical error writing to ${filePath}: ${error.message}`);
            throw error; // Re-throw if it's a persistent error
        }
    }
    throw new Error(`Failed to write ${filePath} after multiple retries.`);
}

// --- API Endpoints for History ---
app.get('/api/history', (req, res) => {
    try {
        const history = readJsonFile(HISTORY_FILE_PATH);
        res.json(history);
    } catch (error) {
        res.status(500).json({ message: 'Error retrieving history', error: error.message });
    }
});

app.post('/api/history', (req, res) => {
    const newEntry = req.body;
    if (!newEntry || !newEntry.instrument || !newEntry.user) {
        return res.status(400).json({ message: 'Invalid history entry data' });
    }
    try {
        const history = readJsonFile(HISTORY_FILE_PATH);
        history.unshift(newEntry); // Add to the beginning
        writeJsonFile(HISTORY_FILE_PATH, history);
        res.status(201).json({ message: 'History entry added', entry: newEntry });
    } catch (error) {
        res.status(500).json({ message: 'Error adding history entry', error: error.message });
    }
});

// --- API Endpoints for Running Instruments ---
app.get('/api/running-instruments', (req, res) => {
    try {
        const running = readJsonFile(RUNNING_INSTRUMENTS_FILE_PATH);
        res.json(running);
    } catch (error) {
        console.error('GET /api/running-instruments failed:', error);
        res.status(500).json({ message: 'Error retrieving running instruments', error: error.message });
    }
});

app.post('/api/running-instruments', (req, res) => {
    const newInstrument = req.body;
    if (!newInstrument || !newInstrument.key || !newInstrument.instrument || !newInstrument.parameter) {
        return res.status(400).json({ message: 'Invalid running instrument data' });
    }
    try {
        let running = readJsonFile(RUNNING_INSTRUMENTS_FILE_PATH);

        // Check if instrument and parameter combination is already running
        const isAlreadyRunning = running.some(item =>
            item.instrument === newInstrument.instrument &&
            item.parameter === newInstrument.parameter
        );
        if (isAlreadyRunning) {
            return res.status(409).json({ message: `เครื่องมือ "${newInstrument.instrument}" (Parameter: "${newInstrument.parameter}") กำลังทำงานอยู่แล้ว` });
        }

        // Check if unique key already exists (should be unique from frontend)
        if (running.find(item => item.key === newInstrument.key)) {
            return res.status(409).json({ message: 'Unique key already exists for a running instrument, possible race condition or duplicate key generation' });
        }

        running.push(newInstrument);
        writeJsonFile(RUNNING_INSTRUMENTS_FILE_PATH, running);
        res.status(201).json({ message: 'Running instrument added', instrument: newInstrument });
    } catch (error) {
        console.error('Error adding running instrument:', error);
        res.status(500).json({ message: 'Error adding running instrument', error: error.message });
    }
});

app.put('/api/running-instruments/:key', (req, res) => {
    const keyToUpdate = req.params.key;
    const updatedData = req.body;
    try {
        let running = readJsonFile(RUNNING_INSTRUMENTS_FILE_PATH);
        const index = running.findIndex(item => item.key === keyToUpdate);
        if (index === -1) {
            return res.status(404).json({ message: 'Running instrument not found' });
        }
        // Merge updated data with existing, ensuring key is not accidentally changed
        running[index] = { ...running[index], ...updatedData, key: keyToUpdate };
        writeJsonFile(RUNNING_INSTRUMENTS_FILE_PATH, running);
        res.json({ message: 'Running instrument updated', instrument: running[index] });
    } catch (error) {
        console.error('Error updating running instrument:', error);
        res.status(500).json({ message: 'Error updating running instrument', error: error.message });
    }
});

app.delete('/api/running-instruments/:key', (req, res) => {
    const keyToDelete = req.params.key;
    try {
        let running = readJsonFile(RUNNING_INSTRUMENTS_FILE_PATH);
        const initialLength = running.length;
        running = running.filter(item => item.key !== keyToDelete);
        if (running.length === initialLength) {
            return res.status(404).json({ message: 'Running instrument not found' });
        }
        writeJsonFile(RUNNING_INSTRUMENTS_FILE_PATH, running);
        res.json({ message: 'Running instrument removed' });
    } catch (error) {
        console.error('Error deleting running instrument:', error);
        res.status(500).json({ message: 'Error deleting running instrument', error: error.message });
    }
});

// --- Start the server ---
app.listen(PORT, () => {
    console.log(`Backend Server is running on http://localhost:${PORT}`);
    console.log(`Frontend is served from http://localhost:${PORT}`);
});