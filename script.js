// ====================================================================================================
// --- public/script.js - START OF FILE (COMPLETE AND FINAL VERSION - PART 1/2) ---
// ====================================================================================================
document.addEventListener('DOMContentLoaded', () => {
    // --- 0. NEW: Backend URL ---
    const BACKEND_URL = 'http://localhost:3000'; // ตรวจสอบให้แน่ใจว่าตรงกับ PORT ใน server.js

    // --- 1. DOM Element References ---
    // Login Elements
    const loginPage = document.getElementById('loginPage');
    const usernameInput = document.getElementById('username');
    const passwordInput = document.getElementById('password');
    const loginButton = document.getElementById('loginButton');
    const loginMessage = document.getElementById('loginMessage');

    // App Elements
    const appContainer = document.getElementById('appContainer');
    const loggedInUserSpan = document.getElementById('loggedInUser');
    const logoutButton = document.getElementById('logoutButton');

    // Main App Controls
    const instrumentSelector = document.getElementById('instrumentSelector');
    const selectedInstrumentDisplay = document.getElementById('selectedInstrumentDisplay').querySelector('span');
    const parameterSelector = document.getElementById('parameterSelector');
    const selectedParameterDisplay = document.getElementById('selectedParameterDisplay').querySelector('span');
    const startButton = document.getElementById('startButton');

    const generalLightbulbIcon = document.getElementById('generalLightbulbIcon');
    const generalStatusText = document.getElementById('generalStatusText');

    const runningInstrumentsContainer = document.getElementById('runningInstrumentsContainer');
    // อ้างอิงถึง element ที่อาจจะถูกสร้างใหม่ได้ใน DOM
    let noRunningInstrumentsMessage = document.getElementById('noRunningInstrumentsMessage');

    const usageHistoryList = document.getElementById('usageHistoryList');

    // Export Elements
    const exportInstrumentFilter = document.getElementById('exportInstrumentFilter');
    const exportViewAllButton = document.getElementById('exportViewAllButton');
    const exportSystemAllButton = document.getElementById('exportSystemAllButton');

    // --- 2. Global State Variables ---
    let usageHistory = []; // ดึงจาก Backend
    const MAX_DISPLAY_HISTORY = 10; // Max items to display in history list

    // Running Instruments state
    // Key: `uniqueKey`, Value: { instrument: string, parameter: string, startTime: Date, user: string, element: HTMLElement, countdownRemaining: number, durationMinutes: number, key: string }
    const runningInstruments = new Map();

    // Key: `uniqueKey`, Value: interval ID for individual countdown
    const runningCountdownIntervals = new Map();

    // Key: parameterName, Value: defaultDurationInMinutes (parsed from parameters.txt)
    const parameterDurations = new Map();

    let currentUser = null;
    let isAdmin = false;

    // สำหรับ Dynamic Dropdown (Parameter -> Instruments)
    let parameterInstrumentMap = new Map();
    let allInstruments = []; // Store all instrument names initially
    let allParameters = []; // Store all parameter names initially

    // --- 3. Core Login/Logout Functions ---

    // Loads user data from users.txt
    async function loadUsers() {
        try {
            const response = await fetch('users.txt');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status} (${response.statusText})`);
            }
            const text = await response.text();
            const users = text.split('\n').map(line => {
                const parts = line.trim().split(',');
                if (parts.length < 2 || !parts[0] || !parts[1]) {
                    console.warn(`Skipping invalid line in users.txt: "${line.trim()}"`);
                    return null;
                }
                return { username: parts[0], password: parts[1], role: parts[2] ? parts[2].toLowerCase() : 'user' };
            }).filter(user => user !== null);
            if (users.length === 0) {
                console.warn('users.txt loaded but contains no valid user entries.');
            }
            return users;
        } catch (error) {
            console.error('Error loading users.txt:', error);
            loginMessage.textContent = `ไม่สามารถโหลดข้อมูลผู้ใช้ได้ (${error.message}) โปรดตรวจสอบไฟล์ users.txt หรือติดต่อผู้ดูแลระบบ`;
            return []; // Return empty array instead of throwing error to allow login process to continue
        }
    }

    // Handles user login
    async function handleLogin() {
        loginMessage.textContent = '';
        const username = usernameInput.value.trim();
        const password = passwordInput.value.trim();

        if (!username || !password) {
            loginMessage.textContent = 'กรุณากรอกชื่อผู้ใช้และรหัสผ่าน';
            return;
        }

        try {
            const users = await loadUsers();
            if (users.length === 0) {
                loginMessage.textContent = loginMessage.textContent || 'ไม่พบข้อมูลผู้ใช้ที่ถูกต้องในระบบ โปรดตรวจสอบไฟล์ users.txt';
                return;
            }

            const foundUser = users.find(user => user.username === username && user.password === password);

            if (foundUser) {
                currentUser = username;
                isAdmin = (foundUser.role === 'admin');
                localStorage.setItem('loggedInUser', username);
                localStorage.setItem('isAdmin', isAdmin);
                loginMessage.textContent = '';
                await showApp();
            } else {
                loginMessage.textContent = 'ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง';
            }
        } catch (error) {
            console.error('Login process failed:', error);
            loginMessage.textContent = `เกิดข้อผิดพลาดในการเข้าสู่ระบบ (${error.message}) โปรดลองอีกครั้ง`;
        }
    }

    // Handles user logout
    function handleLogout() {
        currentUser = null;
        isAdmin = false;
        localStorage.removeItem('loggedInUser');
        localStorage.removeItem('isAdmin');
        hideApp();
        usernameInput.value = '';
        passwordInput.value = '';
        loginMessage.textContent = '';

        // Clear all running instruments UI and intervals
        runningInstrumentsContainer.innerHTML = `<p id="noRunningInstrumentsMessage">ยังไม่มีเครื่องมือใดกำลังทำงาน</p>`;
        noRunningInstrumentsMessage = document.getElementById('noRunningInstrumentsMessage');
        runningInstruments.clear();
        runningCountdownIntervals.forEach(intervalId => clearInterval(intervalId));
        runningCountdownIntervals.clear();

        updateGeneralStatusDisplay();
        instrumentSelector.value = '';
        selectedInstrumentDisplay.textContent = '-';
        parameterSelector.value = '';
        selectedParameterDisplay.textContent = '-';
        updateStartButtonState();
        updateStopButtonStates();
    }

    // Shows the main application UI
    async function showApp() {
        loginPage.classList.add('hidden');
        appContainer.classList.remove('hidden');
        loggedInUserSpan.textContent = `ผู้ใช้: ${currentUser} ${isAdmin ? '(Admin)' : ''}`;

        await fetchHistoryFromBackend();
        await loadParameterInstrumentMap();
        await loadInstruments();
        await loadParameters();
        await fetchRunningInstrumentsFromBackend();

        updateGeneralStatusDisplay();
        updateStartButtonState();
    }

    // Hides the main application UI
    function hideApp() {
        loginPage.classList.remove('hidden');
        appContainer.classList.add('hidden');
    }

    // --- 4. App Data Loading Functions (instruments, parameters, and their mapping) ---

    async function loadParameterInstrumentMap() {
        try {
            const response = await fetch('instrument_parameters.txt');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status} - Could not load instrument_parameters.txt`);
            }
            const text = await response.text();
            parameterInstrumentMap.clear();
            text.split('\n').forEach(line => {
                const parts = line.trim().split(':');
                if (parts.length === 2) {
                    const parameter = parts[0].trim();
                    const instruments = parts[1].split(',').map(inst => inst.trim()).filter(inst => inst !== '');
                    parameterInstrumentMap.set(parameter, instruments);
                }
            });
            console.log('Loaded Parameter-Instrument Map:', parameterInstrumentMap);
        } catch (error) {
            console.error('Error loading parameter-instrument map:', error);
        }
    }

    async function loadInstruments() {
        try {
            const response = await fetch('instruments.txt');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const text = await response.text();
            allInstruments = text.split('\n').map(item => item.trim()).filter(item => item !== '');
            instrumentSelector.innerHTML = '<option value="" disabled selected>กรุณาเลือกเครื่องมือ</option>';
            instrumentSelector.disabled = true;
        } catch (error) {
            console.error('Error loading instruments:', error);
            instrumentSelector.innerHTML = '<option value="" disabled selected>ไม่สามารถโหลดรายชื่อเครื่องมือได้</option>';
            instrumentSelector.disabled = true;
        }
    }

    async function loadParameters() {
        try {
            const response = await fetch('parameters.txt');
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const text = await response.text();
            const parametersData = text.split('\n').map(line => line.trim()).filter(line => line !== '');
            parameterDurations.clear();
            allParameters = [];

            const defaultOption = document.createElement('option');
            defaultOption.value = "";
            defaultOption.textContent = "กรุณาเลือก Parameter";
            defaultOption.disabled = true;
            defaultOption.selected = true;
            parameterSelector.innerHTML = '';
            parameterSelector.appendChild(defaultOption);

            parametersData.forEach(line => {
                const parts = line.split(',');
                const paramName = parts[0].trim();
                let duration = 0;
                if (parts.length > 1) {
                    const parsedDuration = parseInt(parts[1].trim(), 10);
                    if (!isNaN(parsedDuration) && parsedDuration > 0) {
                        duration = parsedDuration;
                    } else {
                        console.warn(`Invalid duration for parameter "${paramName}": ${parts[1]}. Setting to 0 minutes.`);
                    }
                } else {
                    console.warn(`No duration specified for parameter "${paramName}". Setting to 0 minutes.`);
                }
                parameterDurations.set(paramName, duration);
                allParameters.push(paramName);

                const option = document.createElement('option');
                option.value = paramName;
                option.textContent = `${paramName} (${duration} นาที)`;
                parameterSelector.appendChild(option);
            });
            parameterSelector.disabled = (allParameters.length === 0);
        } catch (error) {
            console.error('Error loading parameters:', error);
            parameterSelector.innerHTML = '<option value="" disabled selected>ไม่สามารถโหลด Parameter ได้</option>';
            parameterSelector.disabled = true;
        }
    }

    function populateInstrumentSelector(selectedParameter) {
        instrumentSelector.innerHTML = '';
        const defaultOption = document.createElement('option');
        defaultOption.value = "";
        defaultOption.textContent = "กรุณาเลือกเครื่องมือ";
        defaultOption.disabled = true;
        defaultOption.selected = true;
        instrumentSelector.appendChild(defaultOption);

        if (selectedParameter && parameterInstrumentMap.has(selectedParameter)) {
            const availableInstruments = parameterInstrumentMap.get(selectedParameter);
            availableInstruments.forEach(instrument => {
                const option = document.createElement('option');
                option.value = instrument;
                option.textContent = instrument;
                instrumentSelector.appendChild(option);
            });
            instrumentSelector.disabled = (availableInstruments.length === 0);
        } else {
            instrumentSelector.disabled = true;
        }
        selectedInstrumentDisplay.textContent = '-';
        updateStartButtonState();
    }

    // --- 5. History Management Functions ---

    async function fetchHistoryFromBackend() {
        try {
            const response = await fetch(`${BACKEND_URL}/api/history`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            usageHistory = await response.json();
            populateExportInstrumentFilter();
            filterAndDisplayHistory();
        } catch (error) {
            console.error('Error fetching history from backend:', error);
            usageHistoryList.innerHTML = '<li>ไม่สามารถโหลดประวัติการใช้งานได้จากเซิร์ฟเวอร์</li>';
        }
    }

    async function sendUsageToBackend(instrument, parameter, start, end, originalDurationMinutes, stopReason) {
        const actualDurationMs = end.getTime() - start.getTime();
        const actualUsedMinutes = Math.round(actualDurationMs / (1000 * 60));

        const historyEntry = {
            id: Date.now(),
            user: currentUser,
            instrument: instrument,
            parameter: parameter,
            startTime: start.toLocaleString('th-TH'),
            endTime: end.toLocaleString('th-TH'),
            durationMinutes: originalDurationMinutes,
            actualUsedMinutes: actualUsedMinutes,
            stopReason: stopReason || 'Unknown'
        };

        try {
            const response = await fetch(`${BACKEND_URL}/api/history`, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body: JSON.stringify(historyEntry)
            });

            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            await fetchHistoryFromBackend();
        } catch (error) {
            console.error('Error sending usage to backend:', error);
            alert('เกิดข้อผิดพลาดในการบันทึกประวัติ กรุณาลองใหม่อีกครั้ง');
        }
    }

    function populateExportInstrumentFilter() {
        exportInstrumentFilter.innerHTML = '<option value="all" selected>-- ทั้งหมด --</option>';
        const instrumentsInHistory = new Set();
        usageHistory.forEach(entry => {
            instrumentsInHistory.add(entry.instrument);
        });
        const sortedInstruments = Array.from(instrumentsInHistory).sort();
        sortedInstruments.forEach(instrument => {
            const option = document.createElement('option');
            option.value = instrument;
            option.textContent = instrument;
            exportInstrumentFilter.appendChild(option);
        });
    }

    function filterAndDisplayHistory() {
        let currentFilteredHistory = [...usageHistory];
        const selectedFilterInstrument = exportInstrumentFilter.value;

        if (selectedFilterInstrument !== 'all') {
            currentFilteredHistory = currentFilteredHistory.filter(entry => entry.instrument === selectedFilterInstrument);
        }

        usageHistoryList.innerHTML = '';
        if (currentFilteredHistory.length === 0) {
            const li = document.createElement('li');
            li.textContent = 'ไม่มีประวัติการใช้งานที่ตรงกับตัวกรอง';
            usageHistoryList.appendChild(li);
            return;
        }

        currentFilteredHistory.slice(0, MAX_DISPLAY_HISTORY).forEach(entry => {
            const li = document.createElement('li');
            li.textContent = `[${entry.instrument}] (${entry.parameter}) โดย ${entry.user} เริ่ม: ${entry.startTime}, สิ้นสุด: ${entry.endTime}, ตั้งค่า: ${entry.durationMinutes} นาที, ใช้งานจริง: ${entry.actualUsedMinutes} นาที (${entry.stopReason})`;
            usageHistoryList.appendChild(li);
        });
    }

    // --- 6. Persistent State Management (Running Instruments) ---

    async function fetchRunningInstrumentsFromBackend() {
        try {
            const response = await fetch(`${BACKEND_URL}/api/running-instruments`);
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
            const runningInstrumentsData = await response.json();

            // Clear current running instruments UI and state
            runningInstrumentsContainer.innerHTML = '';
            runningInstruments.clear();
            runningCountdownIntervals.forEach(intervalId => clearInterval(intervalId));
            runningCountdownIntervals.clear();

            const now = new Date();
            let instrumentsToRemoveFromBackend = [];

            // ตรวจสอบและจัดการข้อความ "ยังไม่มีเครื่องมือใดกำลังทำงาน"
            if (runningInstrumentsData.length === 0) {
                if (!noRunningInstrumentsMessage || !document.body.contains(noRunningInstrumentsMessage)) {
                    noRunningInstrumentsMessage = document.createElement('p');
                    noRunningInstrumentsMessage.id = 'noRunningInstrumentsMessage';
                    runningInstrumentsContainer.appendChild(noRunningInstrumentsMessage);
                }
                noRunningInstrumentsMessage.textContent = 'ยังไม่มีเครื่องมือใดกำลังทำงาน';
                noRunningInstrumentsMessage.style.display = 'block';
            } else {
                if (noRunningInstrumentsMessage) {
                    noRunningInstrumentsMessage.style.display = 'none';
                }
            }

            for (const item of runningInstrumentsData) {
                const startTime = new Date(item.startTime);
                const elapsedSeconds = Math.floor((now.getTime() - startTime.getTime()) / 1000);
                const originalTotalSeconds = item.durationMinutes * 60;

                if (elapsedSeconds >= originalTotalSeconds) {
                    const actualEndTimeMs = startTime.getTime() + (originalTotalSeconds * 1000);
                    const actualEndTime = new Date(actualEndTimeMs);
                    await sendUsageToBackend(item.instrument, item.parameter, startTime, actualEndTime, item.durationMinutes, 'Countdown Finished (Offline)');
                    instrumentsToRemoveFromBackend.push(item.key);
                } else {
                    const newCountdownRemaining = originalTotalSeconds - elapsedSeconds;
                    await addRunningInstrumentToUI(item.instrument, item.parameter, startTime, item.user, item.durationMinutes, newCountdownRemaining, item.key);
                }
            }

            for (const key of instrumentsToRemoveFromBackend) {
                await removeRunningInstrumentFromBackend(key);
            }

            updateGeneralStatusDisplay();
            updateStopButtonStates();
            updateStartButtonState();
        } catch (error) {
            console.error('Error fetching running instruments from backend:', error);
            runningInstrumentsContainer.innerHTML = `<p id="noRunningInstrumentsMessage">ไม่สามารถโหลดเครื่องมือที่กำลังทำงานได้</p>`;
            noRunningInstrumentsMessage = document.getElementById('noRunningInstrumentsMessage');
            updateGeneralStatusDisplay();
            updateStartButtonState();
        }
    }

    // --- 7. Running Instrument UI & Logic ---

    async function updateRunningInstrumentCountdown(key, countdownRemaining) {
        try {
            await fetch(`${BACKEND_URL}/api/running-instruments/${key}`, {
                method: 'PUT',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ countdownRemaining: countdownRemaining })
            });
        } catch (error) {
            console.error('Error updating running instrument countdown on backend:', error);
        }
    }

// ====================================================================================================
// --- public/script.js - END OF PART 1/2 ---
// ====================================================================================================
// ====================================================================================================
// --- public/script.js - START OF PART 2/2 (COMPLETE AND FINAL VERSION) ---
// ====================================================================================================

    function updateRunningCountdownTimers(uniqueKey) {
        const data = runningInstruments.get(uniqueKey);
        if (!data || !data.element) {
            clearInterval(runningCountdownIntervals.get(uniqueKey));
            runningCountdownIntervals.delete(uniqueKey);
            return;
        }

        const timerElement = data.element.querySelector('.running-instrument-timer');
        if (timerElement) {
            data.countdownRemaining--;
            updateRunningInstrumentCountdown(uniqueKey, data.countdownRemaining);

            if (data.countdownRemaining <= 60) { // 1 นาทีสุดท้าย
                timerElement.classList.add('critical');
                timerElement.classList.remove('warning');
            } else if (data.countdownRemaining <= 300) { // 5 นาทีสุดท้าย
                timerElement.classList.add('warning');
                timerElement.classList.remove('critical');
            } else {
                timerElement.classList.remove('warning', 'critical');
            }

            if (data.countdownRemaining <= 0) {
                clearInterval(runningCountdownIntervals.get(uniqueKey));
                runningCountdownIntervals.delete(uniqueKey);
                const endTime = new Date();
                sendUsageToBackend(data.instrument, data.parameter, data.startTime, endTime, data.durationMinutes, 'Countdown Finished');
                removeRunningInstrumentFromUI(uniqueKey);
                updateStartButtonState();
            } else {
                const minutes = Math.floor(data.countdownRemaining / 60);
                const seconds = data.countdownRemaining % 60;
                timerElement.textContent = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;
                runningInstruments.set(uniqueKey, { ...data, countdownRemaining: data.countdownRemaining });
            }
        }
    }

    function updateStopButtonStates() {
        runningInstruments.forEach((data, key) => {
            const stopButton = data.element.querySelector('.stop-btn-small');
            if (stopButton) {
                if (isAdmin || currentUser === data.user) {
                    stopButton.disabled = false;
                    stopButton.title = '';
                    if (isAdmin && currentUser !== data.user) {
                        stopButton.classList.add('admin-stop-btn');
                        stopButton.title = `Admin สามารถหยุดการใช้งานของ ${data.user} ได้`;
                    } else {
                        stopButton.classList.remove('admin-stop-btn');
                    }
                } else {
                    stopButton.disabled = true;
                    stopButton.title = `มีเพียง ${data.user} เท่านั้นที่สามารถหยุดได้`;
                    stopButton.classList.remove('admin-stop-btn');
                }
            }
        });
    }

    async function addRunningInstrumentToUI(instrumentName, parameterName, startTime, startedByUser, durationMinutes, initialCountdownRemaining = null, existingKey = null) {
        const uniqueKey = existingKey || `${instrumentName}-${parameterName}-${Date.now()}`;

        if (noRunningInstrumentsMessage) {
            noRunningInstrumentsMessage.style.display = 'none';
        }

        const card = document.createElement('div');
        card.classList.add('running-instrument-card');
        card.dataset.instrument = instrumentName;
        card.dataset.parameter = parameterName;
        card.dataset.key = uniqueKey;

        const countdownSeconds = durationMinutes * 60;
        let currentCountdown = initialCountdownRemaining !== null ? initialCountdownRemaining : countdownSeconds;

        card.innerHTML = `
            <div class="running-instrument-info">
                <i class="fas fa-lightbulb on"></i>
                <div class="details">
                    <span class="instrument-name">${instrumentName}</span>
                    <span class="parameter-name">(${parameterName})</span>
                    <span class="user-name">โดย: ${startedByUser}</span>
                    <span class="initial-duration">ตั้งค่า: ${durationMinutes} นาที</span>
                </div>
            </div>
            <div class="running-instrument-timer">--:--</div>
            <button class="stop-btn-small" data-key="${uniqueKey}">หยุด</button>
        `;
        runningInstrumentsContainer.appendChild(card);

        runningInstruments.set(uniqueKey, {
            instrument: instrumentName,
            parameter: parameterName,
            startTime: startTime,
            user: startedByUser,
            element: card,
            countdownRemaining: currentCountdown,
            durationMinutes: durationMinutes,
            key: uniqueKey
        });

        const intervalId = setInterval(() => updateRunningCountdownTimers(uniqueKey), 1000);
        runningCountdownIntervals.set(uniqueKey, intervalId);

        updateRunningCountdownTimers(uniqueKey);

        const stopButton = card.querySelector('.stop-btn-small');
        stopButton.addEventListener('click', handleStopRunningInstrument);

        if (!existingKey) {
            try {
                const response = await fetch(`${BACKEND_URL}/api/running-instruments`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json' },
                    body: JSON.stringify({
                        key: uniqueKey,
                        instrument: instrumentName,
                        parameter: parameterName,
                        startTime: startTime.toISOString(),
                        user: startedByUser,
                        countdownRemaining: currentCountdown,
                        durationMinutes: durationMinutes
                    })
                });

                if (!response.ok) {
                    clearInterval(runningCountdownIntervals.get(uniqueKey));
                    runningCountdownIntervals.delete(uniqueKey);
                    runningInstrumentsContainer.removeChild(card);
                    runningInstruments.delete(uniqueKey);
                    updateGeneralStatusDisplay();
                    throw new Error(`HTTP error! status: ${response.status} (${response.statusText})`);
                }
            } catch (error) {
                console.error('Error adding running instrument to backend:', error);
                alert('ไม่สามารถบันทึกการเริ่มเครื่องมือบนเซิร์ฟเวอร์ได้ กรุณาลองใหม่อีกครั้ง');
                throw error;
            }
        }

        if (isAdmin || currentUser === startedByUser) {
            stopButton.disabled = false;
            if (isAdmin && currentUser !== startedByUser) {
                stopButton.classList.add('admin-stop-btn');
                stopButton.title = `Admin สามารถหยุดการใช้งานของ ${startedByUser} ได้`;
            } else {
                stopButton.classList.remove('admin-stop-btn');
            }
        } else {
            stopButton.disabled = true;
            stopButton.title = `มีเพียง ${startedByUser} เท่านั้นที่สามารถหยุดได้`;
            stopButton.classList.remove('admin-stop-btn');
        }

        updateGeneralStatusDisplay();
    }

    async function removeRunningInstrumentFromBackend(key) {
        try {
            const response = await fetch(`${BACKEND_URL}/api/running-instruments/${key}`, {
                method: 'DELETE'
            });
            if (!response.ok) {
                throw new Error(`HTTP error! status: ${response.status}`);
            }
        } catch (error) {
            console.error('Error removing running instrument from backend:', error);
        }
    }

    function removeRunningInstrumentFromUI(uniqueKey, removeFromBackend = true) {
        const data = runningInstruments.get(uniqueKey);
        if (data && data.element) {
            runningInstrumentsContainer.removeChild(data.element);
        }
        runningInstruments.delete(uniqueKey);

        const intervalId = runningCountdownIntervals.get(uniqueKey);
        if (intervalId) {
            clearInterval(intervalId);
            runningCountdownIntervals.delete(uniqueKey);
        }

        if (runningInstruments.size === 0) {
            if (!noRunningInstrumentsMessage || !document.body.contains(noRunningInstrumentsMessage)) {
                noRunningInstrumentsMessage = document.createElement('p');
                noRunningInstrumentsMessage.id = 'noRunningInstrumentsMessage';
                runningInstrumentsContainer.appendChild(noRunningInstrumentsMessage);
            }
            noRunningInstrumentsMessage.textContent = 'ยังไม่มีเครื่องมือใดกำลังทำงาน';
            noRunningInstrumentsMessage.style.display = 'block';
        }

        updateGeneralStatusDisplay();
        if (removeFromBackend) {
            removeRunningInstrumentFromBackend(uniqueKey);
        }
    }

    function handleStopRunningInstrument(event) {
        const uniqueKeyToStop = event.target.dataset.key;
        const data = runningInstruments.get(uniqueKeyToStop);

        if (data) {
            if (!isAdmin && currentUser !== data.user) {
                alert(`คุณ (${currentUser}) ไม่มีสิทธิ์หยุดการใช้งานเครื่องมือนี้ เพราะถูกเริ่มโดย ${data.user}`);
                return;
            }

            const intervalId = runningCountdownIntervals.get(uniqueKeyToStop);
            if (intervalId) {
                clearInterval(intervalId);
                runningCountdownIntervals.delete(uniqueKeyToStop);
            }

            const endTime = new Date();
            sendUsageToBackend(data.instrument, data.parameter, data.startTime, endTime, data.durationMinutes, 'Manually Stopped');
            removeRunningInstrumentFromUI(uniqueKeyToStop);
            console.log(`Tool "${data.instrument}" with Parameter "${data.parameter}" stopped by ${currentUser} at:`, endTime.toLocaleString('th-TH'));
            updateStartButtonState();
        }
    }

    function updateStartButtonState() {
        const selectedInstrument = instrumentSelector.value;
        const selectedParameter = parameterSelector.value;
        const isInstrumentSelected = selectedInstrument !== '';
        const isParameterSelected = selectedParameter !== '';

        const isAlreadyRunning = Array.from(runningInstruments.values()).some(
            item => item.instrument === selectedInstrument && item.parameter === selectedParameter
        );

        startButton.disabled = !(isInstrumentSelected && isParameterSelected && !isAlreadyRunning);
    }

    function updateGeneralStatusDisplay() {
        if (runningInstruments.size > 0) {
            generalLightbulbIcon.classList.remove('off');
            generalLightbulbIcon.classList.add('on');
            generalStatusText.textContent = `${runningInstruments.size} เครื่องมือ กำลังทำงาน`;
        } else {
            generalLightbulbIcon.classList.remove('on');
            generalLightbulbIcon.classList.add('off');
            generalStatusText.textContent = 'ยังไม่มีเครื่องมือใดทำงาน';
        }
    }

    // --- 8. Event Listeners ---

    // Login Page Events
    loginButton.addEventListener('click', handleLogin);
    passwordInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleLogin();
        }
    });

    // App Page Events
    logoutButton.addEventListener('click', handleLogout);

    parameterSelector.addEventListener('change', () => {
        const selectedParameter = parameterSelector.value;
        selectedParameterDisplay.textContent = selectedParameter === '' ? '-' : selectedParameter;
        populateInstrumentSelector(selectedParameter);
        updateStartButtonState();
    });

    instrumentSelector.addEventListener('change', () => {
        const selectedInstrument = instrumentSelector.value;
        selectedInstrumentDisplay.textContent = selectedInstrument === '' ? '-' : selectedInstrument;
        updateStartButtonState();
    });

    startButton.addEventListener('click', async () => {
        const currentSelectedInstrument = instrumentSelector.value;
        const currentSelectedParameter = parameterSelector.value;

        const isAlreadyRunningOnFrontend = Array.from(runningInstruments.values()).some(
            item => item.instrument === currentSelectedInstrument && item.parameter === currentSelectedParameter
        );

        if (currentSelectedInstrument === '' || currentSelectedParameter === '') {
            alert('กรุณาเลือกเครื่องมือและ Parameter ก่อนเริ่มใช้งาน');
            return;
        }

        if (isAlreadyRunningOnFrontend) {
            alert(`เครื่องมือ "${currentSelectedInstrument}" กำลังทำงานกับ Parameter "${currentSelectedParameter}" อยู่แล้ว!`);
            return;
        }

        const duration = parameterDurations.get(currentSelectedParameter);
        if (duration === undefined || duration <= 0) {
            alert(`ไม่สามารถเริ่มใช้งานได้: Parameter "${currentSelectedParameter}" ไม่มีเวลาถอยหลังที่กำหนด หรือมีค่าน้อยกว่าหรือเท่ากับ 0.`);
            return;
        }

        const startTime = new Date();
        const uniqueKey = `${currentSelectedInstrument}-${currentSelectedParameter}-${Date.now()}`;

        try {
            await addRunningInstrumentToUI(currentSelectedInstrument, currentSelectedParameter, startTime, currentUser, duration, null, uniqueKey);
            console.log(`Tool "${currentSelectedInstrument}" with Parameter "${currentSelectedParameter}" started by ${currentUser} for ${duration} minutes at:`, startTime.toLocaleString('th-TH'));
            instrumentSelector.value = '';
            selectedInstrumentDisplay.textContent = '-';
            parameterSelector.value = '';
            selectedParameterDisplay.textContent = '-';
            updateStartButtonState();
        } catch (error) {
            console.error('Error starting instrument:', error);
            if (error.message && error.message.includes('HTTP error! status: 409')) {
                alert(`ไม่สามารถเริ่มใช้งานได้: เครื่องมือ "${currentSelectedInstrument}" (Parameter: "${currentSelectedParameter}") กำลังทำงานอยู่แล้ว!`);
                await fetchRunningInstrumentsFromBackend();
                updateStartButtonState();
            } else {
                alert(`เกิดข้อผิดพลาดในการเริ่มใช้งานเครื่องมือ: ${error.message}`);
            }
        }
    });

    // --- Export History Event Listeners ---
    function formatHistoryForTxt(historyToFormat, formatType = 'view') {
        if (formatType === 'system') {
            let textContent = "";
            if (historyToFormat.length === 0) {
                textContent += "ไม่มีประวัติการใช้งานที่ตรงกับเงื่อนไขนี้\n";
            } else {
                textContent += "ID             ผู้ใช้งาน       เครื่องมือ       Parameter            เวลาเริ่มต้น             เวลาสิ้นสุด              ตั้งค่า(นาที)  ใช้งานจริง(นาที) เหตุผลที่หยุด\n";
                textContent += "-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------\n";
                historyToFormat.forEach(entry => {
                    const id = String(entry.id);
                    const user = entry.user || '';
                    const instrument = entry.instrument || '';
                    const parameter = entry.parameter || '';
                    const startTime = entry.startTime || '';
                    const endTime = entry.endTime || '';
                    const durationMinutes = String(entry.durationMinutes);
                    const actualUsedMinutes = String(entry.actualUsedMinutes);
                    const stopReason = entry.stopReason || '';
                    textContent += `${id.padEnd(15)} ${user.padEnd(15)} ${instrument.padEnd(15)} ${parameter.padEnd(20)} ${startTime.padEnd(25)} ${endTime.padEnd(25)} ${durationMinutes.padEnd(12)} ${actualUsedMinutes.padEnd(15)} ${stopReason}\n`;
                });
            }
            return textContent;
        } else {
            let viewContent = `ประวัติการใช้งานเครื่องมือ\n`;
            viewContent += "--------------------------------------------------\n";
            if (historyToFormat.length === 0) {
                viewContent += "ไม่มีประวัติการใช้งานที่ตรงกับเงื่อนไขนี้\n";
            } else {
                historyToFormat.forEach(entry => {
                    viewContent += `ID: ${entry.id}\n`;
                    viewContent += `ผู้ใช้งาน: ${entry.user}\n`;
                    viewContent += `เครื่องมือ: ${entry.instrument}\n`;
                    viewContent += `Parameter: ${entry.parameter}\n`;
                    viewContent += `เวลาเริ่มต้น: ${entry.startTime}\n`;
                    viewContent += `เวลาสิ้นสุด: ${entry.endTime}\n`;
                    viewContent += `ตั้งค่าระยะเวลา: ${entry.durationMinutes} นาที\n`;
                    viewContent += `ใช้งานจริง: ${entry.actualUsedMinutes} นาที\n`;
                    viewContent += `เหตุผลที่หยุด: ${entry.stopReason}\n`;
                    viewContent += "--------------------------------------------------\n";
                });
            }
            return viewContent;
        }
    }

    function downloadTxtFile(content, filename) {
        const blob = new Blob([content], { type: 'text/plain;charset=utf-8' });
        const a = document.createElement('a');
        a.href = URL.createObjectURL(blob);
        a.download = filename;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        URL.revokeObjectURL(a.href);
    }

    function getFilteredHistoryForExport() {
        let filteredHistory = [...usageHistory];
        const selectedFilterInstrument = exportInstrumentFilter.value;
        if (selectedFilterInstrument !== 'all') {
            filteredHistory = filteredHistory.filter(entry => entry.instrument === selectedFilterInstrument);
        }
        return filteredHistory;
    }

    exportViewAllButton.addEventListener('click', () => {
        const filteredHistory = getFilteredHistoryForExport();
        const filename = `tool_usage_history_view_${new Date().toISOString().slice(0, 10)}.txt`;
        downloadTxtFile(formatHistoryForTxt(filteredHistory, 'view'), filename);
    });

    exportSystemAllButton.addEventListener('click', () => {
        const filteredHistory = getFilteredHistoryForExport();
        const filename = `tool_usage_history_system_${new Date().toISOString().slice(0, 10)}.txt`;
        downloadTxtFile(formatHistoryForTxt(filteredHistory, 'system'), filename);
    });

    exportInstrumentFilter.addEventListener('change', filterAndDisplayHistory);

    // --- 9. Initial Setup and Check for Login Status ---
    const storedUser = localStorage.getItem('loggedInUser');
    const storedIsAdmin = localStorage.getItem('isAdmin');
    if (storedUser) {
        currentUser = storedUser;
        isAdmin = (storedIsAdmin === 'true');
        showApp();
    } else {
        hideApp();
    }
});
// ====================================================================================================
// --- public/script.js - END OF PART 2/2 (COMPLETE AND FINAL VERSION) ---
// ====================================================================================================