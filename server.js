const express = require('express');
const cors = require('cors');
const path = require('path');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware
app.use(cors());
app.use(express.json());
app.use(express.static(path.join(__dirname, '.')));

// ================ BANKER'S ALGORITHM IMPLEMENTATION ================

class BankersAlgorithm {
    constructor(allocation, max, available) {
        this.allocation = allocation;
        this.max = max;
        this.available = available;
        this.n = allocation.length; // number of processes
        this.m = allocation[0].length; // number of resources
        this.need = this.calculateNeed();
        this.executionLog = [];
    }

    calculateNeed() {
        const need = [];
        for (let i = 0; i < this.n; i++) {
            need[i] = [];
            for (let j = 0; j < this.m; j++) {
                need[i][j] = this.max[i][j] - this.allocation[i][j];
            }
        }
        return need;
    }

    isSafe() {
        const work = [...this.available];
        const finish = Array(this.n).fill(false);
        const safeSequence = [];
        this.executionLog = [];

        const initialLog = {
            step: 0,
            message: 'Starting safety check algorithm',
            work: [...work],
            finish: [...finish],
            processChecked: null
        };
        this.executionLog.push(initialLog);

        for (let count = 0; count < this.n; count++) {
            let found = false;

            for (let i = 0; i < this.n; i++) {
                if (!finish[i]) {
                    let canAllocate = true;

                    for (let j = 0; j < this.m; j++) {
                        if (this.need[i][j] > work[j]) {
                            canAllocate = false;
                            break;
                        }
                    }

                    if (canAllocate) {
                        for (let j = 0; j < this.m; j++) {
                            work[j] += this.allocation[i][j];
                        }

                        finish[i] = true;
                        safeSequence.push(i);
                        found = true;

                        const log = {
                            step: count + 1,
                            message: `Process P${i} completed successfully. Released resources.`,
                            work: [...work],
                            finish: [...finish],
                            processChecked: i,
                            canAllocate: true
                        };
                        this.executionLog.push(log);
                        break;
                    }
                }
            }

            if (!found) {
                const log = {
                    step: count + 1,
                    message: 'No process found that can be satisfied. Deadlock detected!',
                    work: [...work],
                    finish: [...finish],
                    processChecked: null,
                    deadlock: true
                };
                this.executionLog.push(log);
                return { isSafe: false, sequence: [], executionLog: this.executionLog };
            }
        }

        return { isSafe: true, sequence: safeSequence, executionLog: this.executionLog };
    }

    getAvailableHistory() {
        const history = [{ label: 'Initial', values: [...this.available], process: null }];
        const work = [...this.available];
        const result = this.isSafe();

        if (result.isSafe) {
            for (const processId of result.sequence) {
                for (let j = 0; j < this.m; j++) {
                    work[j] += this.allocation[processId][j];
                }
                history.push({
                    label: `After P${processId}`,
                    values: [...work],
                    process: processId
                });
            }
        }

        return history;
    }

    getResourceUtilization() {
        const totalResources = [];
        const utilizedResources = [];

        for (let j = 0; j < this.m; j++) {
            let total = this.available[j];
            for (let i = 0; i < this.n; i++) {
                total += this.allocation[i][j];
            }
            totalResources.push(total);
            utilizedResources.push(this.available[j]);
        }

        return { totalResources, utilizedResources };
    }

    getProcessResourceDemand() {
        const data = [];
        for (let i = 0; i < this.n; i++) {
            data.push({
                process: `P${i}`,
                allocated: this.allocation[i].reduce((a, b) => a + b, 0),
                needed: this.need[i].reduce((a, b) => a + b, 0),
                maxDemand: this.max[i].reduce((a, b) => a + b, 0)
            });
        }
        return data;
    }
}

// ================ API ENDPOINTS ================

app.post('/api/analyze', (req, res) => {
    try {
        const { allocation, max, available } = req.body;

        // Validation
        if (!allocation || !max || !available) {
            return res.status(400).json({ error: 'Missing required fields' });
        }

        const n = allocation.length;
        const m = allocation[0].length;

        // Validate dimensions
        if (max.length !== n || available.length !== m) {
            return res.status(400).json({ error: 'Matrix dimensions do not match' });
        }

        // Validate values
        for (let i = 0; i < n; i++) {
            for (let j = 0; j < m; j++) {
                if (allocation[i][j] > max[i][j]) {
                    return res.status(400).json({ 
                        error: `Process P${i} allocation exceeds max for resource R${j}` 
                    });
                }
            }
        }

        // Run algorithm
        const algo = new BankersAlgorithm(allocation, max, available);
        const result = algo.isSafe();
        const availableHistory = algo.getAvailableHistory();
        const resourceUtilization = algo.getResourceUtilization();
        const processResourceDemand = algo.getProcessResourceDemand();

        res.json({
            isSafe: result.isSafe,
            sequence: result.sequence,
            need: algo.need,
            availableHistory: availableHistory,
            resourceUtilization: resourceUtilization,
            processResourceDemand: processResourceDemand,
            executionLog: result.executionLog,
            message: result.isSafe 
                ? 'System is in a SAFE state. All processes can complete without deadlock.'
                : 'System is in an UNSAFE state. Deadlock is possible.'
        });

    } catch (error) {
        console.error('Error:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
});

// Request resources endpoint
app.post('/api/request', (req, res) => {
    try {
        const { allocation, max, available, processId, request } = req.body;
        if (!allocation || !max || !available || processId === undefined || !request) {
            return res.status(400).json({ error: 'Missing required fields for request' });
        }

        const n = allocation.length;
        const m = allocation[0].length;
        if (processId < 0 || processId >= n) {
            return res.status(400).json({ error: 'Invalid processId' });
        }
        if (request.length !== m) {
            return res.status(400).json({ error: 'Request vector length mismatch' });
        }

        // compute need
        const need = [];
        for (let i = 0; i < n; i++) {
            need[i] = [];
            for (let j = 0; j < m; j++) {
                need[i][j] = max[i][j] - allocation[i][j];
            }
        }

        // check request <= need
        for (let j = 0; j < m; j++) {
            if (request[j] > need[processId][j]) {
                return res.status(400).json({ error: `Request exceeds remaining need for resource R${j}` });
            }
        }
        // check request <= available
        for (let j = 0; j < m; j++) {
            if (request[j] > available[j]) {
                return res.status(400).json({ error: `Not enough available resources for R${j}` });
            }
        }

        // simulate allocation
        const newAlloc = allocation.map(arr => arr.slice());
        const newAvail = available.slice();
        for (let j = 0; j < m; j++) {
            newAlloc[processId][j] += request[j];
            newAvail[j] -= request[j];
        }

        // safety check
        const algo = new BankersAlgorithm(newAlloc, max, newAvail);
        const result = algo.isSafe();

        res.json({
            granted: result.isSafe,
            newAllocation: newAlloc,
            newAvailable: newAvail,
            safeSequence: result.sequence,
            message: result.isSafe ? 'Request can be granted safely' : 'Request would lead to unsafe state'
        });
    } catch (error) {
        console.error('Error in request endpoint:', error);
        res.status(500).json({ error: 'Internal server error', details: error.message });
    }
});

app.get('/api/health', (req, res) => {
    res.json({ status: 'Server is running', timestamp: new Date().toISOString() });
});

// Serve index.html
app.get('/', (req, res) => {
    res.sendFile(path.join(__dirname, 'index.html'));
});

// Start server
app.listen(PORT, () => {
    console.log(`\n╔════════════════════════════════════════════╗`);
    console.log(`║  Banker's Algorithm Simulator              ║`);
    console.log(`║  Server running at http://localhost:${PORT}    ║`);
    console.log(`╚════════════════════════════════════════════╝\n`);
});
