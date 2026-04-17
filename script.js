// --- 1. Global Variables & State ---
let currentUser = null;
let myChart = null;
let currentSubject = "";
let syllabusData = {};
let plannerTasks = [];

// --- 2. Firebase Authentication Logic ---
firebase.auth().onAuthStateChanged(user => {
    const loader = document.getElementById("loader");

    if (user) {
        currentUser = user;
        document.getElementById("auth-overlay").style.display = "none";
        loadUserData();
    } else {
        // LOGOUT hone par ya login na hone par bhi loader hatana zaroori hai
        currentUser = null;
        document.getElementById("auth-overlay").style.display = "flex";

        // Loader ko yahan bhi hide karein taaki login screen dikhe
        if (loader) {
            loader.style.opacity = "0";
            setTimeout(() => (loader.style.display = "none"), 500);
        }
    }
});

async function handleAuth() {
    const email = document.getElementById("auth-email").value;
    const pass = document.getElementById("auth-pass").value;
    const errorEl = document.getElementById("auth-error");
    if (!email || !pass) {
        errorEl.innerText = "Please Enter Email and password !";
        return;
    }

    try {
        await firebase.auth().signInWithEmailAndPassword(email, pass);
    } catch (error) {
        if (
            error.code === "auth/user-not-found" ||
            error.code === "auth/invalid-credential" ||
            error.code === "auth/wrong-password"
        ) {
            try {
                await firebase
                    .auth()
                    .createUserWithEmailAndPassword(email, pass);
            } catch (signupErr) {
                errorEl.innerText = "Signup failed: " + signupErr.message;
            }
        } else {
            errorEl.innerText = error.message;
        }
    }
}

async function logout() {
    const result = await Swal.fire({
        title: "Logout?",
        text: "Are you sure you want to securely log out of your account?",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#ff5252",
        cancelButtonColor: "#4A90E2",
        confirmButtonText: "Yes, Log Out "
    });

    if (result.isConfirmed) {
        await firebase.auth().signOut();
        location.reload();
    }
}

// --- 3. Data Loading & Initialization ---
// --- Updated loadUserData to fetch Real Stats ---
async function loadUserData() {
    if (!currentUser) return;
    try {
        const [sDoc, planDoc, pDoc] = await Promise.all([
            db
                .collection("users")
                .doc(currentUser.uid)
                .collection("data")
                .doc("syllabus")
                .get(),
            db
                .collection("users")
                .doc(currentUser.uid)
                .collection("data")
                .doc("planner")
                .get(),
            db
                .collection("users")
                .doc(currentUser.uid)
                .collection("data")
                .doc("profile")
                .get()
        ]);

        if (sDoc.exists) {
            syllabusData = sDoc.data();
            currentSubject = Object.keys(syllabusData)[0] || "";
        }

        if (planDoc.exists) {
            plannerTasks = planDoc.data().tasks || [];
        }

        if (pDoc.exists) {
            const data = pDoc.data();

            // 1. Real Study Hours Display
            updateStudyHoursUI(data.totalStudyMinutes || 0);

            // 2. Real Streak Check
            checkAndRotateStreak(data);

            // 3. Countdown & Profile UI
            if (data.targetExamName)
                document.getElementById("exam-name-display").innerHTML =
                    `<span class="material-icons-round" style="font-size: 22px; color: var(--primary);">hourglass_bottom</span> ${data.targetExamName} Countdown`;
            if (data.targetExamDate)
                targetExamTimestamp = new Date(data.targetExamDate).getTime();
            updateUI(data);
        } else {
            document.getElementById("onboardingModal").style.display = "flex";
        }

        // Hide Loader
        const loader = document.getElementById("loader");
        if (loader) {
            loader.style.opacity = "0";
            setTimeout(() => (loader.style.display = "none"), 500);
        }

        renderSubjectList();
        loadChapters(currentSubject);
        renderPlanner();
        generateCalendar();
        updateAnalyticsData();
        updateDashboardGoal();
        renderUpcoming();
        generateActivityHeatmap(); // Ab ye real data fetch karega
    } catch (e) {
        console.error("Load Error:", e);
    }
}

async function checkAndRotateStreak(data) {
    const today = new Date().toISOString().split("T")[0]; // YYYY-MM-DD
    const lastLogin = data.lastLoginDate;
    let streak = data.streak || 0;

    if (lastLogin === today) {
        // Aaj pehle hi login ho chuka hai, kuch mat karo
    } else {
        const yesterday = new Date();
        yesterday.setDate(yesterday.getDate() - 1);
        const yesterdayStr = yesterday.toISOString().split("T")[0];

        if (lastLogin === yesterdayStr) {
            streak += 1; // Lagatar login
        } else {
            streak = 1; // Streak toot gayi, reset to 1
        }

        // Update Firebase
        await db
            .collection("users")
            .doc(currentUser.uid)
            .collection("data")
            .doc("profile")
            .set(
                {
                    streak: streak,
                    lastLoginDate: today
                },
                { merge: true }
            );
    }

    document.getElementById("stat-streak").innerText =
        `${streak} Day${streak > 1 ? "s" : ""}`;
}

// --- 4. Navigation & Sidebar ---
function showPage(pageId) {
    document
        .querySelectorAll(".page-section")
        .forEach(p => p.classList.remove("active-page"));
    const target = document.getElementById(pageId + "-page");
    if (target) target.classList.add("active-page");

    // 👇 NAYA LOGIC: Back button ko hide/show karne ke liye 👇
    const backBtn = document.getElementById("back-to-dash-btn");
    if (backBtn) {
        if (pageId === "dashboard") {
            backBtn.style.display = "none"; // Dashboard par button chup jaye
        } else {
            backBtn.style.display = "flex"; // Baaki sab pages par dikhe
        }
    }
    // 👆 NAYA LOGIC KHATAM 👆

    if (pageId === "analytics") {
        setTimeout(() => {
            initPerformanceChart();
            initStrengthRadarChart();
        }, 100);
    }

    const titleMap = {
        dashboard: "Dashboard",
        analytics: "Analytics",
        syllabus: "Syllabus Tracker",
        planner: "Daily Planner",
        arena: "Quiz Arena",
        profile: "My Profile",
        settings: "Settings",
        timer: "Focus Timer"
    };
    document.getElementById("page-title").innerText =
        titleMap[pageId] || "TaiyariTrack";

    document
        .querySelectorAll(".nav-item")
        .forEach(item => item.classList.remove("active"));
    // Match by onclick string
    document.querySelectorAll(".nav-item").forEach(item => {
        if (
            item.getAttribute("onclick") &&
            item.getAttribute("onclick").includes(`'${pageId}'`)
        ) {
            item.classList.add("active");
        }
    });

    toggleSidebar();
    if (pageId === "settings") updateSettingsPage();
}

function toggleSidebar() {
    if (window.innerWidth > 768) {
        // Desktop par body par class toggle karo
        document.body.classList.toggle("sidebar-collapsed");
    } else {
        // Mobile par purana logic (active class)
        const sidebar = document.getElementById("sidebar");
        sidebar.classList.toggle("active");
    }
}

function closeSidebar() {
    const sidebar = document.getElementById("sidebar");
    const overlay = document.getElementById("sidebarOverlay");
    if (sidebar) sidebar.classList.remove("active");
    if (overlay) overlay.classList.remove("active");
}

// --- 5. Syllabus Logic ---
function renderSubjectList() {
    const list = document.getElementById("subject-list");
    if (!list) return;
    list.innerHTML = "";
    Object.keys(syllabusData).forEach(sub => {
        const div = document.createElement("div");
        div.className = `sub-nav-item ${sub === currentSubject ? "active" : ""}`;

        // UI FIX: Gap aur alignment ke liye inline styles
        div.style.display = "flex";
        div.style.justifyContent = "space-between";
        div.style.alignItems = "center";
        div.style.padding = "10px 12px"; // Andar ka gap
        div.style.marginBottom = "8px"; // Do subjects (Math/English) ke beech ka gap
        div.style.borderRadius = "10px";

        // FIX: Delete button par padding aur stopPropagation
        div.innerHTML = `
            <span style="flex:1; cursor:pointer; font-weight:500;" onclick="switchSubject('${sub}')">${sub}</span>
            <span class="material-icons-round" onclick="event.stopPropagation(); deleteSubject('${sub}')" style="font-size:20px; color:var(--danger); cursor:pointer; padding: 5px; border-radius: 6px; background: rgba(255, 71, 87, 0.1);">delete</span>
        `;
        list.appendChild(div);
    });
}

function switchSubject(sub) {
    currentSubject = sub;
    renderSubjectList();
    loadChapters(sub);
}

async function deleteSubject(sub) {
    // Await lagakar pehle popup ka wait karenge
    const result = await Swal.fire({
        title: `Delete ${sub}?`,
        text: "All chapters inside this subject will be permanently deleted",
        icon: "warning",
        showCancelButton: true,
        confirmButtonColor: "#ff4757",
        cancelButtonColor: "#888",
        confirmButtonText: "Yes, Delete it!"
    });

    // Agar user ne Yes dabaya
    if (result.isConfirmed) {
        delete syllabusData[sub]; // Data delete
        currentSubject = Object.keys(syllabusData)[0] || ""; // Naya subject select

        renderSubjectList();
        loadChapters(currentSubject); // UI update

        await saveSyllabusToFirebase(); // Firebase update

        Swal.fire("Deleted!", `${sub} delete ho gaya hai.`, "success");
    }
}

function loadChapters(subName) {
    const tbody = document.getElementById("chapter-list-body");
    const title = document.getElementById("current-subject-title");
    if (!tbody || !title) return;
    title.innerText = subName || "Add a Subject to Start";
    tbody.innerHTML = "";

    if (subName && syllabusData[subName]) {
        syllabusData[subName].forEach((ch, i) => {
            const tr = document.createElement("tr");
            tr.innerHTML = `<td><strong>${ch.name}</strong></td>
                <td><input type="checkbox" ${ch.done ? "checked" : ""} onchange="toggleStatus('${subName}', ${i}, 'done')"></td>
                <td><input type="checkbox" ${ch.r1 ? "checked" : ""} onchange="toggleStatus('${subName}', ${i}, 'r1')"></td>
                <td><input type="checkbox" ${ch.r2 ? "checked" : ""} onchange="toggleStatus('${subName}', ${i}, 'r2')"></td>
                <td><span class="material-icons-round" onclick="deleteChapter('${subName}', ${i})" style="color:#ff4757; cursor:pointer; font-size:20px;">delete_outline</span></td>`;
            tbody.appendChild(tr);
        });
    }
}

async function saveSyllabusToFirebase() {
    if (!currentUser) return;
    await db
        .collection("users")
        .doc(currentUser.uid)
        .collection("data")
        .doc("syllabus")
        .set(syllabusData);
    updateAnalyticsData();
    showSyncing();
}

async function toggleStatus(sub, idx, key) {
    syllabusData[sub][idx][key] = !syllabusData[sub][idx][key];
    await saveSyllabusToFirebase();

    // Naya: Agar user ne chapter 'done' tick kiya hai, toh activity record karo
    if (key === "done" && syllabusData[sub][idx][key] === true) {
        await recordActivity();
    }
}

async function deleteChapter(sub, idx) {
    const result = await Swal.fire({
        title: "Delete Chapter?",
        text: "Are you sure you want to remove this chapter?",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#ff4757"
    });

    if (result.isConfirmed) {
        syllabusData[sub].splice(idx, 1);
        loadChapters(sub);
        await saveSyllabusToFirebase();
    }
}

// --- 6. Planner Logic ---
function renderPlanner() {
    const cont = document.getElementById("planner-tasks");
    if (!cont) return;
    cont.innerHTML = "";

    const searchTerm = (
        document.getElementById("task-search")?.value || ""
    ).toLowerCase();
    const filter = document.getElementById("task-filter")?.value || "all";

    let filteredTasks = plannerTasks.filter(t => {
        const matchesSearch = t.text.toLowerCase().includes(searchTerm);
        let matchesFilter = true;
        if (filter === "high") matchesFilter = t.priority === "high";
        if (filter === "pending") matchesFilter = !t.done;
        return matchesSearch && matchesFilter;
    });

    if (filteredTasks.length === 0) {
        cont.innerHTML =
            '<p style="text-align:center; color:#888; padding:20px;">No targets found!</p>';
        return;
    }

    filteredTasks.forEach(t => {
        const i = plannerTasks.indexOf(t); // Asli index nikalna
        const div = document.createElement("div");
        div.className = `task-card ${t.priority} ${t.done ? "completed" : ""}`;
        div.innerHTML = `<div><strong>${t.text}</strong><br><small>${t.priority.toUpperCase()}</small></div>
            <div style="display:flex; align-items:center; gap:10px;">
                <input type="checkbox" ${t.done ? "checked" : ""} onchange="toggleTask(${i})">
                <span class="material-icons-round" onclick="deleteTask(${i})" style="color:#ff4757; cursor:pointer;">delete</span>
            </div>`;
        cont.appendChild(div);
    });
}

async function savePlanner() {
    if (!currentUser) return;
    await db
        .collection("users")
        .doc(currentUser.uid)
        .collection("data")
        .doc("planner")
        .set({ tasks: plannerTasks });
    showSyncing();
    renderPlanner();
    updateDashboardGoal();
    renderUpcoming();
}

// --- Global Activity Tracker (Instant Update) ---
async function recordActivity() {
    if (!currentUser) return;

    // 1. Aaj ki exact local date nikalna
    const currD = new Date();
    const today = `${currD.getFullYear()}-${String(currD.getMonth() + 1).padStart(2, "0")}-${String(currD.getDate()).padStart(2, "0")}`;

    // 2. Firebase me save karna (Background me hota rahega)
    const activityRef = db
        .collection("users")
        .doc(currentUser.uid)
        .collection("activityLog")
        .doc(today);
    const doc = await activityRef.get();
    let count = 1;
    if (doc.exists) {
        count = (doc.data().count || 0) + 1;
    }
    await activityRef.set({ count: count });

    // 🚀 3. INSTANT UI UPDATE (Bina Firebase ka wait kiye)

    // Calendar ke "Today" box ko turant highlight karna
    const todayBox = document.querySelector(".cal-date.today");
    if (todayBox) {
        todayBox.classList.add("has-activity");
        todayBox.onclick = () => {
            Swal.fire({
                title: "Activity Recorded! 🔥",
                html: `<div style="display:flex; align-items:center; justify-content:center; gap:8px;">
                        <span class="material-icons-round" style="color:var(--success);">check_circle</span>
                        You completed <strong>${count} targets</strong> on this day!
                       </div>`,
                icon: "success",
                confirmButtonColor: "var(--primary)"
            });
        };
    }

    // Heatmap ko bhi turant update karna
    generateActivityHeatmap();
}

async function toggleTask(i) {
    plannerTasks[i].done = !plannerTasks[i].done;
    await savePlanner();

    // Agar task 'done' hua hai, toh activity log update karo
    if (plannerTasks[i].done) {
        const today = new Date().toISOString().split("T")[0];
        const activityRef = db
            .collection("users")
            .doc(currentUser.uid)
            .collection("activityLog")
            .doc(today);

        const doc = await activityRef.get();
        let count = 1;
        if (doc.exists) {
            count = (doc.data().count || 0) + 1;
        }
        await activityRef.set({ count: count });
        generateActivityHeatmap(); // Refresh heatmap
    }
}

async function deleteTask(i) {
    const result = await Swal.fire({
        title: "Delete Task?",
        text: "Are you sure you want to remove this task from your planner?",
        icon: "question",
        showCancelButton: true,
        confirmButtonColor: "#ff4757"
    });

    if (result.isConfirmed) {
        plannerTasks.splice(i, 1);
        await savePlanner();
    }
}

function updateDashboardGoal() {
    const total = plannerTasks.length;
    const completed = plannerTasks.filter(t => t.done).length;
    const goalText = document.querySelector(".goal-card strong");
    if (goalText)
        goalText.innerText =
            total > 0 ? `${completed}/${total} Tasks Done` : "No tasks today";

    const dashUpcoming = document.getElementById("dash-upcoming");
    if (dashUpcoming) {
        const priorityTasks = plannerTasks
            .filter(t => !t.done)
            .sort((a, b) => (a.priority === "high" ? -1 : 1));
        dashUpcoming.innerHTML = "";
        if (priorityTasks.length === 0) {
            dashUpcoming.innerHTML =
                '<li style="color:#888; font-size:0.8rem;">All clear! ✅</li>';
        } else {
            priorityTasks.slice(0, 3).forEach(task => {
                dashUpcoming.innerHTML += `<li style="display:flex; align-items:center; gap:10px; margin-bottom:10px; list-style:none;">
                    <span style="width:8px; height:8px; background:${task.priority === "high" ? "#ff4757" : "#4A90E2"}; border-radius:50%;"></span>
                    <div><p style="font-size:0.85rem; font-weight:600; margin:0;">${task.text}</p></div></li>`;
            });
        }
    }
}

function renderUpcoming() {
    const container = document.querySelector(".upcoming-card");
    if (!container) return;
    const urgentTasks = plannerTasks.filter(
        t => t.priority === "high" && !t.done
    );
    let html = "<h4>Urgent Alerts</h4>";
    if (urgentTasks.length === 0) {
        html +=
            '<p style="font-size:0.8rem; color:#888; padding:10px;">No urgent tasks. Good job!</p>';
    } else {
        urgentTasks.forEach(task => {
            html += `<div class="upcoming-item"><span class="dot orange"></span><div><p>${task.text}</p><small>Finish ASAP</small></div></div>`;
        });
    }
    container.innerHTML = html;
}

// --- 7. Analytics & Calendar ---
async function generateCalendar() {
    const grid = document.getElementById("calendar-grid");
    const label = document.getElementById("cal-month-year");
    if (!grid || !currentUser) return;

    const now = new Date();
    label.innerText = now.toLocaleString("default", {
        month: "long",
        year: "numeric"
    });

    // Fetch activity data from Firebase
    let activityData = {};
    const snapshot = await db
        .collection("users")
        .doc(currentUser.uid)
        .collection("activityLog")
        .get();
    snapshot.forEach(doc => {
        activityData[doc.id] = doc.data().count;
    });

    const firstDay = new Date(now.getFullYear(), now.getMonth(), 1).getDay();
    const daysInMonth = new Date(
        now.getFullYear(),
        now.getMonth() + 1,
        0
    ).getDate();
    grid.innerHTML = "";

    ["S", "M", "T", "W", "T", "F", "S"].forEach(d => {
        const s = document.createElement("div");
        s.className = "cal-day-name";
        s.innerText = d;
        grid.appendChild(s);
    });

    for (let i = 0; i < firstDay; i++)
        grid.appendChild(document.createElement("div"));

    for (let d = 1; d <= daysInMonth; d++) {
        const div = document.createElement("div");
        div.className = "cal-date";

        // Strictly using local time format (YYYY-MM-DD)
        const dateStr = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(d).padStart(2, "0")}`;

        if (d === now.getDate()) div.classList.add("today");

        // Check for study activity
        if (activityData[dateStr]) {
            div.classList.add("has-activity");
            const count = activityData[dateStr];
            div.onclick = () => {
                Swal.fire({
                    title: `Activity on ${d} ${now.toLocaleString("default", { month: "short" })}`,
                    html: `<div style="display:flex; align-items:center; justify-content:center; gap:8px;">
                            <span class="material-icons-round" style="color:var(--success);">check_circle</span>
                            You completed <strong>${count} targets</strong> on this day!
                           </div>`,
                    icon: "success",
                    confirmButtonColor: "var(--primary)"
                });
            };
        } else {
            div.onclick = () => {
                Swal.fire({
                    title: "No Activity Found",
                    html: `<div style="display:flex; align-items:center; justify-content:center; gap:8px;">
                            <span class="material-icons-round" style="color:var(--warning);">info</span>
                            Consistency is the key to success. Start today!
                           </div>`,
                    icon: "info"
                });
            };
        }

        div.innerText = d;
        grid.appendChild(div);
    }
}

function updateAnalyticsData() {
    let t = 0,
        d = 0,
        r1 = 0,
        r2 = 0;
    Object.values(syllabusData).forEach(chapters => {
        chapters.forEach(ch => {
            t++;
            if (ch.done) d++;
            if (ch.r1) r1++;
            if (ch.r2) r2++;
        });
    });
    const p = t > 0 ? (d / t) * 100 : 0;
    const pBar = document.getElementById("level-progress-bar");
    if (pBar) pBar.style.width = p + "%";
    const pTxt = document.getElementById("level-text");
    if (pTxt) pTxt.innerText = Math.round(p) + "% Completed";

    if (document.getElementById("r1-progress")) {
        document.getElementById("r1-progress").style.width =
            (t > 0 ? (r1 / t) * 100 : 0) + "%";
        document.getElementById("r1-text").innerText =
            `${r1}/${t} Chapters (R1)`;
        document.getElementById("r2-progress").style.width =
            (t > 0 ? (r2 / t) * 100 : 0) + "%";
        document.getElementById("r2-text").innerText =
            `${r2}/${t} Chapters (Mastery)`;
    }
    // Weak Subject Suggestion Logic
    let weakestSub = "";
    let lowestScore = 100;

    Object.keys(syllabusData).forEach(sub => {
        if (syllabusData[sub].length > 0) {
            let doneCount = syllabusData[sub].filter(ch => ch.done).length;
            let score = (doneCount / syllabusData[sub].length) * 100;
            if (score < lowestScore) {
                lowestScore = score;
                weakestSub = sub;
            }
        }
    });

    const suggBox = document.getElementById("smart-suggestion");
    if (suggBox && weakestSub !== "") {
        suggBox.style.display = "block";
        document.getElementById("weak-subject-name").innerText =
            weakestSub + " (Score: " + Math.round(lowestScore) + "%)";
    }
}

function initPerformanceChart() {
    const ctx = document.getElementById("performanceChart");
    if (!ctx) return;

    const labels = Object.keys(syllabusData);
    if (labels.length === 0) {
        labels.push("Maths", "English"); // Fallback for empty state
    }

    // Alag-alag metrics calculate karna
    const completionData = labels.map(s => {
        if (!syllabusData[s]) return 0;
        const total = syllabusData[s].length;
        return total > 0
            ? (syllabusData[s].filter(ch => ch.done).length / total) * 100
            : 0;
    });

    const r1Data = labels.map(s => {
        if (!syllabusData[s]) return 0;
        const total = syllabusData[s].length;
        return total > 0
            ? (syllabusData[s].filter(ch => ch.r1).length / total) * 100
            : 0;
    });

    const r2Data = labels.map(s => {
        if (!syllabusData[s]) return 0;
        const total = syllabusData[s].length;
        return total > 0
            ? (syllabusData[s].filter(ch => ch.r2).length / total) * 100
            : 0;
    });

    if (myChart) myChart.destroy();

    // Naya Grouped Bar Chart
    myChart = new Chart(ctx, {
        type: "bar",
        data: {
            labels: labels,
            datasets: [
                {
                    label: "Syllabus Done %",
                    data: completionData,
                    backgroundColor: "#4A90E2",
                    borderRadius: 4
                },
                {
                    label: "R1 Revision %",
                    data: r1Data,
                    backgroundColor: "#feca57",
                    borderRadius: 4
                },
                {
                    label: "R2 Mastery %",
                    data: r2Data,
                    backgroundColor: "#1dd1a1",
                    borderRadius: 4
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                y: {
                    beginAtZero: true,
                    max: 100,
                    grid: { color: "rgba(0,0,0,0.05)" }
                },
                x: { grid: { display: false } }
            },
            plugins: {
                legend: { position: "bottom" }
            }
        }
    });
}

let strengthRadarChart = null;

function initStrengthRadarChart() {
    const ctx = document.getElementById("strengthRadarChart");
    if (!ctx) return;

    // Subjects ke naam nikalna
    const labels = Object.keys(syllabusData);
    if (labels.length === 0) {
        labels.push("Maths", "Reasoning", "English", "GS"); // Fallback for empty state
    }

    // Har subject ki strength calculate karna (Completion + Revisions)
    const chartData = labels.map(sub => {
        if (syllabusData[sub] && syllabusData[sub].length > 0) {
            const total = syllabusData[sub].length;
            let score = 0;
            syllabusData[sub].forEach(ch => {
                if (ch.done) score += 1; // Syllabus complete ka 1 point
                if (ch.r1) score += 0.5; // R1 ka 0.5 point
                if (ch.r2) score += 0.5; // R2 ka 0.5 point
            });
            // Max score ek chapter ka 2 ho sakta hai. Percentage mein convert:
            return Math.min(100, (score / (total * 2)) * 100);
        }
        return Math.floor(Math.random() * 40) + 20; // Agar subject khali hai toh demo data
    });

    if (strengthRadarChart) strengthRadarChart.destroy();

    // Premium Glow aur Gradient Effect Radar ke andar
    const gradientBlue = ctx
        .getContext("2d")
        .createLinearGradient(0, 0, 0, 300);
    gradientBlue.addColorStop(0, "rgba(74, 144, 226, 0.6)");
    gradientBlue.addColorStop(1, "rgba(74, 144, 226, 0.1)");

    const isDarkMode =
        document.documentElement.getAttribute("data-theme") === "dark";
    const gridColor = isDarkMode
        ? "rgba(255, 255, 255, 0.1)"
        : "rgba(0, 0, 0, 0.1)";
    const textColor = isDarkMode ? "#94a3b8" : "#636e72";

    strengthRadarChart = new Chart(ctx, {
        type: "radar",
        data: {
            labels: labels,
            datasets: [
                {
                    label: "Subject Strength %",
                    data: chartData,
                    backgroundColor: gradientBlue,
                    borderColor: "#4A90E2",
                    pointBackgroundColor: "#ffffff",
                    pointBorderColor: "#4A90E2",
                    pointHoverBackgroundColor: "#4A90E2",
                    pointHoverBorderColor: "#ffffff",
                    pointRadius: 4,
                    pointHoverRadius: 7,
                    borderWidth: 2,
                    fill: true
                }
            ]
        },
        options: {
            responsive: true,
            maintainAspectRatio: false,
            scales: {
                r: {
                    angleLines: { color: gridColor },
                    grid: { color: gridColor, circular: true },
                    pointLabels: {
                        font: {
                            size: 12,
                            family: "'Segoe UI', sans-serif",
                            weight: "600"
                        },
                        color: textColor
                    },
                    ticks: {
                        display: false, // Clean look ke liye numbers hide kiye hain
                        min: 0,
                        max: 100
                    }
                }
            },
            plugins: {
                legend: { display: false },
                tooltip: {
                    backgroundColor: "rgba(15, 23, 42, 0.9)",
                    titleColor: "#ffffff",
                    bodyColor: "#e2e8f0",
                    padding: 12,
                    cornerRadius: 12,
                    displayColors: false,
                    callbacks: {
                        label: function (context) {
                            return `Strength: ${Math.round(context.raw)}%`;
                        }
                    }
                }
            }
        }
    });
}

// --- Onboarding Logic ---
async function saveOnboardingData() {
    const name = document.getElementById("onboard-name").value.trim();
    const exam = document.getElementById("onboard-exam").value.trim();

    if (!name || !exam) {
        Swal.fire(
            "Incomplete",
            "Please enter your Name and Target Exam!",
            "warning"
        );
        return;
    }

    if (currentUser) {
        // Firebase mein default profile banayein
        await db
            .collection("users")
            .doc(currentUser.uid)
            .collection("data")
            .doc("profile")
            .set(
                {
                    name: name,
                    exam: exam,
                    photo: "https://via.placeholder.com/100"
                },
                { merge: true }
            );

        // Default Subject bhi add kar dete hain taaki blank na lage
        syllabusData = { Mathematics: [] };
        await db
            .collection("users")
            .doc(currentUser.uid)
            .collection("data")
            .doc("syllabus")
            .set(syllabusData);

        // UI Update aur modal close
        updateUI({ name, exam, photo: "https://via.placeholder.com/100" });
        closeModal("onboardingModal");
        renderSubjectList();

        Swal.fire("Awesome! Welcome, ${name}! Let's begin your journey.");
    }
}

// --- 8. Profile & Helpers ---
function updateUI(data) {
    if (document.getElementById("display-name"))
        document.getElementById("display-name").innerText =
            data.name || "Aspirant";
    if (document.getElementById("display-exam"))
        document.getElementById("display-exam").innerText =
            data.exam || "Target Exam";
    if (document.getElementById("display-photo"))
        document.getElementById("display-photo").src =
            data.photo || "https://via.placeholder.com/100";

    if (document.getElementById("side-name"))
        document.getElementById("side-name").innerText =
            data.name || "Aspirant";
    if (document.getElementById("side-exam"))
        document.getElementById("side-exam").innerText =
            data.exam || "Target Exam";

    const sidePhoto = document.getElementById("side-photo");
    if (sidePhoto)
        sidePhoto.src = data.photo || "https://via.placeholder.com/100";

    const welcome = document.getElementById("welcome-user");
    if (welcome)
        welcome.innerText = `Welcome, ${data.name ? data.name.split(" ")[0] : "Aspirant"}! 👋`;
}

async function saveProfile() {
    const name = document.getElementById("edit-name-input").value;
    const exam = document.getElementById("edit-exam-input").value;
    const photoInput = document.getElementById("edit-photo-input");
    let photo = document.getElementById("display-photo").src;

    if (photoInput.files[0]) {
        photo = await new Promise(res => {
            const r = new FileReader();
            r.onload = e => res(e.target.result);
            r.readAsDataURL(photoInput.files[0]);
        });
    }

    await db
        .collection("users")
        .doc(currentUser.uid)
        .collection("data")
        .doc("profile")
        .set({ name, exam, photo });
    updateUI({ name, exam, photo });
    closeModal("editModal");
}

// Global UI Functions
function closeModal(id) {
    document.getElementById(id).style.display = "none";
}
function openEditModal() {
    if (currentUser) {
        document.getElementById("edit-name-input").value =
            document.getElementById("display-name").innerText;
        document.getElementById("edit-exam-input").value =
            document.getElementById("display-exam").innerText;
    }
    document.getElementById("editModal").style.display = "flex";
}

function addSubject() {
    document.getElementById("subjectModal").style.display = "flex";
}
function addChapter() {
    if (!currentSubject) {
        Swal.fire(
            "Subject Missing",
            "Please select or add a subject first!",
            "info"
        );
        return;
    }
    document.getElementById("chapterModal").style.display = "flex";
}
function addPlannerTask() {
    document.getElementById("plannerModal").style.display = "flex";
}

async function confirmAddSubject() {
    const val = document.getElementById("new-subject-name").value.trim();
    // 👇 NAYA LOGIC: Check if subject already exists
    if (syllabusData[val]) {
        Swal.fire("Hold on!", "Yeh subject pehle se add hai.", "warning");
        return;
    }
    syllabusData[val] = [];
    currentSubject = val;
    renderSubjectList();
    loadChapters(val);
    closeModal("subjectModal");
    await saveSyllabusToFirebase();
    document.getElementById("new-subject-name").value = "";
}

async function confirmAddChapter() {
    const val = document.getElementById("new-chapter-name").value.trim();
    if (val && currentSubject) {
        syllabusData[currentSubject].push({
            name: val,
            done: false,
            r1: false,
            r2: false
        });
        loadChapters(currentSubject);
        closeModal("chapterModal");
        await saveSyllabusToFirebase();
        document.getElementById("new-chapter-name").value = "";
    }
}

async function confirmAddTask() {
    const text = document.getElementById("task-input").value.trim();
    const priority = document.getElementById("task-priority").value;
    if (text) {
        plannerTasks.push({ text, priority, done: false });
        await savePlanner();
        closeModal("plannerModal");
        document.getElementById("task-input").value = "";
    }
}

// Theme & Settings
function toggleDarkMode() {
    const html = document.documentElement;
    const isDark = html.getAttribute("data-theme") === "dark";
    const newTheme = isDark ? "light" : "dark";
    html.setAttribute("data-theme", newTheme);
    localStorage.setItem("theme", newTheme);
    const toggle = document.getElementById("dark-mode-toggle");
    if (toggle) toggle.checked = newTheme === "dark";
}

function updateSettingsPage() {
    if (currentUser) {
        const emailSpan = document.getElementById("settings-email");
        if (emailSpan) emailSpan.innerText = currentUser.email;
    }
}

async function resetAllData() {
    const result = await Swal.fire({
        title: "Are you absolutely sure?",
        text: "WARNING: All your data will be permanently deleted. This action cannot be undone!",
        icon: "error",
        showCancelButton: true,
        confirmButtonColor: "#ff5252",
        cancelButtonColor: "#888",
        confirmButtonText: "Yes, Reset it!"
    });

    if (result.isConfirmed) {
        try {
            await Promise.all([
                db
                    .collection("users")
                    .doc(currentUser.uid)
                    .collection("data")
                    .doc("syllabus")
                    .delete(),
                db
                    .collection("users")
                    .doc(currentUser.uid)
                    .collection("data")
                    .doc("planner")
                    .delete()
            ]);
            await Swal.fire(
                "Deleted!",
                "Your data has been cleared successfully.",
                "success"
            );
            location.reload();
        } catch (e) {
            Swal.fire("Failed to reset data. Please try again.", "error");
        }
    }
}

function exportData() {
    const backup = { syllabus: syllabusData, planner: plannerTasks };
    const dataStr =
        "data:text/json;charset=utf-8," +
        encodeURIComponent(JSON.stringify(backup));
    const dl = document.createElement("a");
    dl.setAttribute("href", dataStr);
    dl.setAttribute("download", "taiyaritrack_backup.json");
    dl.click();
}
// ==========================================
// NEW FEATURES: Quote, Countdown, Heatmap
// ==========================================

// 1. Daily Quote Logic
const motivationQuotes = [
    "Push yourself, because no one else is going to do it for you.",
    "Success is not final, failure is not fatal: it is the courage to continue that counts.",
    "Hard work beats talent when talent doesn't work hard.",
    "The secret of getting ahead is getting started.",
    "Your future is created by what you do today, not tomorrow."
];

function loadDailyQuote() {
    const qEl = document.getElementById("daily-quote");
    if (qEl) {
        const randomQuote =
            motivationQuotes[
                Math.floor(Math.random() * motivationQuotes.length)
            ];
        qEl.innerText = `"${randomQuote}"`;
    }
}

let targetExamTimestamp = null;

// Modal Open Function
function openExamModal() {
    document.getElementById("examModal").style.display = "flex";
}

// Save Exam Data to Firebase (CRITICAL FIX)
async function saveExamSettings() {
    const name = document.getElementById("target-exam-name").value;
    const date = document.getElementById("target-exam-date").value;

    if (!name || !date) {
        Swal.fire(
            "Missing Info",
            "Please provide the Exam Name and Date!",
            "info"
        );
        return;
    }

    if (currentUser) {
        await db
            .collection("users")
            .doc(currentUser.uid)
            .collection("data")
            .doc("profile")
            .set(
                {
                    targetExamName: name,
                    targetExamDate: date
                },
                { merge: true }
            );

        // BUG FIX 1: data variable yahan nahi tha, isliye crash ho raha tha. Ab theek hai!
        document.getElementById("exam-name-display").innerHTML =
            `<span class="material-icons-round" style="font-size: 22px; color: var(--primary);">hourglass_bottom</span> ${name} Countdown`;

        targetExamTimestamp = new Date(date).getTime();

        // BUG FIX 2: Agar timer zero ho gaya tha toh elements wapas laane ke liye
        const timerContainer = document.getElementById("exam-timer");
        if (timerContainer && !document.getElementById("cd-days")) {
            timerContainer.innerHTML = `
                <div class="time-box"><span id="cd-days">00</span><small>Days</small></div>
                <div class="time-box"><span id="cd-hours">00</span><small>Hours</small></div>
                <div class="time-box"><span id="cd-mins">00</span><small>Mins</small></div>
                <div class="time-box"><span id="cd-secs">00</span><small>Secs</small></div>
            `;
        }

        closeModal("examModal");
        Swal.fire(
            "Success!",
            "Your exam target has been successfully updated.",
            "success"
        );
    }
}

// Updated Countdown Update (Interval function - BUG FIX)
function updateCountdown() {
    if (!targetExamTimestamp) return;

    const now = new Date().getTime();
    const distance = targetExamTimestamp - now;

    // BUG FIX 3: Box delete karne ki jagah bas 00 00 dikhayenge, taaki code crash na ho
    if (distance < 0) {
        const dEl = document.getElementById("cd-days");
        if (dEl) {
            document.getElementById("cd-days").innerText = "00";
            document.getElementById("cd-hours").innerText = "00";
            document.getElementById("cd-mins").innerText = "00";
            document.getElementById("cd-secs").innerText = "00";
        }
        return;
    }

    const days = Math.floor(distance / (1000 * 60 * 60 * 24));
    const hours = Math.floor(
        (distance % (1000 * 60 * 60 * 24)) / (1000 * 60 * 60)
    );
    const mins = Math.floor((distance % (1000 * 60 * 60)) / (1000 * 60));
    const secs = Math.floor((distance % (1000 * 60)) / 1000);

    const dElCheck = document.getElementById("cd-days");
    if (dElCheck) {
        document.getElementById("cd-days").innerText = days
            .toString()
            .padStart(2, "0");
        document.getElementById("cd-hours").innerText = hours
            .toString()
            .padStart(2, "0");
        document.getElementById("cd-mins").innerText = mins
            .toString()
            .padStart(2, "0");
        document.getElementById("cd-secs").innerText = secs
            .toString()
            .padStart(2, "0");
    }
}

// Dynamic Heatmap (Task completion ke base par)
async function generateActivityHeatmap() {
    const container = document.getElementById("activity-heatmap");
    if (!container || !currentUser) return;
    container.innerHTML = "";

    let activityData = {};
    try {
        const snapshot = await db
            .collection("users")
            .doc(currentUser.uid)
            .collection("activityLog")
            .get();
        snapshot.forEach(doc => {
            activityData[doc.id] = doc.data().count;
        });
    } catch (e) {
        console.log("No activity data yet");
    }

    for (let i = 0; i < 105; i++) {
        const box = document.createElement("div");
        box.className = "heat-box";

        const d = new Date();
        d.setDate(d.getDate() - (104 - i));
        const dateStr = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;

        const taskCount = activityData[dateStr] || 0;

        // Agar data 0 hai, toh koi class add nahi hogi (Grey rahega)
        if (taskCount > 0 && taskCount <= 2) box.classList.add("heat-1");
        else if (taskCount > 2 && taskCount <= 4) box.classList.add("heat-2");
        else if (taskCount > 4 && taskCount <= 6) box.classList.add("heat-3");
        else if (taskCount > 6) box.classList.add("heat-4");

        box.title = `${dateStr}: ${taskCount} tasks done`;
        container.appendChild(box);
    }
}

// ==========================================
// NEW FEATURE: Focus Timer (Pomodoro) + Custom Settings
// ==========================================

// FIX 1: Agar galti se pehle NaN save ho gaya ho, toh usko wapas 25/5 par reset kar dega
let customFocusTime = parseInt(localStorage.getItem("focusTime"));
if (isNaN(customFocusTime) || customFocusTime < 1) customFocusTime = 25;

let customBreakTime = parseInt(localStorage.getItem("breakTime"));
if (isNaN(customBreakTime) || customBreakTime < 1) customBreakTime = 5;

let timerInterval;
let currentModeType = "focus"; // 'focus' ya 'break'
let timeLeft = customFocusTime * 60;
let isRunning = false;

function updateTimerDisplay() {
    const mins = Math.floor(timeLeft / 60);
    const secs = timeLeft % 60;
    const displayEl = document.getElementById("pomodoro-time");
    if (displayEl) {
        displayEl.innerText = `${mins.toString().padStart(2, "0")}:${secs.toString().padStart(2, "0")}`;
    }
}

function setTimerMode(modeType, btnElement) {
    if (isRunning) {
        Swal.fire(
            "Timer is running!",
            "Please pause the current session first.",
            "warning"
        );
        return;
    }

    currentModeType = modeType;
    timeLeft = (modeType === "focus" ? customFocusTime : customBreakTime) * 60;
    updateTimerDisplay();

    document
        .querySelectorAll(".timer-mode-btn")
        .forEach(btn => btn.classList.remove("active"));
    btnElement.classList.add("active");
}

function startTimer() {
    const startBtn = document.getElementById("start-timer-btn");
    const timerCard = document.querySelector(".focus-timer-card");

    if (isRunning) {
        clearInterval(timerInterval);
        isRunning = false;
        startBtn.innerText = "START";
        startBtn.style.background = "var(--primary)";
        timerCard.classList.remove("timer-running");
    } else {
        isRunning = true;
        startBtn.innerText = "PAUSE";
        startBtn.style.background = "var(--warning)";
        timerCard.classList.add("timer-running");

        timerInterval = setInterval(() => {
            timeLeft--;
            updateTimerDisplay();

            if (timeLeft <= 0) {
                clearInterval(timerInterval);
                isRunning = false;
                timerCard.classList.remove("timer-running");
                startBtn.innerText = "START";
                startBtn.style.background = "var(--primary)";

                let audio = new Audio(
                    "https://assets.mixkit.co/active_storage/sfx/2869/2869-preview.mp3"
                );
                audio
                    .play()
                    .catch(e => console.log("Audio play prevented by browser"));

                if (currentModeType === "focus") {
                    Swal.fire(
                        "Session Complete! 🎉",
                        `You completed a ${customFocusTime}-minute focus session. It has been added to your study hours.`,
                        "success"
                    );
                    addStudyHours(customFocusTime);
                } else {
                    Swal.fire(
                        "Break Over!",
                        "Time to get back to studying.",
                        "info"
                    );
                }

                timeLeft =
                    (currentModeType === "focus"
                        ? customFocusTime
                        : customBreakTime) * 60;
                updateTimerDisplay();
            }
        }, 1000);
    }
}

function resetTimer() {
    clearInterval(timerInterval);
    isRunning = false;
    timeLeft =
        (currentModeType === "focus" ? customFocusTime : customBreakTime) * 60;
    updateTimerDisplay();

    const startBtn = document.getElementById("start-timer-btn");
    startBtn.innerText = "START";
    startBtn.style.background = "var(--primary)";
    document
        .querySelector(".focus-timer-card")
        .classList.remove("timer-running");
}

// FIX 2: Security check agar user input khali chhod de
function saveTimerSettings() {
    const fInput = document.getElementById("setting-focus-time").value;
    const bInput = document.getElementById("setting-break-time").value;

    const fTime = parseInt(fInput);
    const bTime = parseInt(bInput);

    // Agar box khali hai, ya number nahi hai (NaN), ya 1 se kam hai
    if (
        !fInput ||
        !bInput ||
        isNaN(fTime) ||
        isNaN(bTime) ||
        fTime < 1 ||
        bTime < 1
    ) {
        Swal.fire(
            "Invalid Input",
            "Please enter a valid time (at least 1 minute).",
            "warning"
        );
        return; // Code yahi ruk jayega, aage galat data save nahi karega
    }

    customFocusTime = fTime;
    customBreakTime = bTime;

    localStorage.setItem("focusTime", customFocusTime);
    localStorage.setItem("breakTime", customBreakTime);

    if (!isRunning) {
        timeLeft =
            (currentModeType === "focus" ? customFocusTime : customBreakTime) *
            60;
        updateTimerDisplay();
    }

    Swal.fire(
        "Saved!",
        "Timer preferences have been updated successfully.",
        "success"
    );
}

// Simulated Study Hours update (Demo for now, later sync with Firebase)
async function addStudyHours(minutes) {
    if (!currentUser) return;

    const profileRef = db
        .collection("users")
        .doc(currentUser.uid)
        .collection("data")
        .doc("profile");
    const pDoc = await profileRef.get();

    // Ab hum hours ki jagah total minutes save karenge taaki hisab ekdum accurate rahe
    let currentTotalMins = 0;
    if (pDoc.exists) {
        currentTotalMins = pDoc.data().totalStudyMinutes || 0;
    }

    let newTotalMins = currentTotalMins + minutes;

    // Save to Firebase
    await profileRef.set({ totalStudyMinutes: newTotalMins }, { merge: true });

    // Update UI
    updateStudyHoursUI(newTotalMins);
}

// UI update karne ka naya function
function updateStudyHoursUI(totalMins) {
    const hrs = Math.floor(totalMins / 60);
    const mins = Math.floor(totalMins % 60);

    let displayStr = "0 mins";
    if (hrs > 0) displayStr = `${hrs}h ${mins}m`;
    else if (mins > 0) displayStr = `${mins} mins`;

    document.getElementById("stat-hours").innerText = displayStr;
}

// --- Quick Links Policy Modal ---
function showPolicy(title, content) {
    const isDark =
        document.documentElement.getAttribute("data-theme") === "dark";

    Swal.fire({
        title: `<strong>${title}</strong>`,
        html: `<div style="text-align: left; font-size: 0.9rem; line-height: 1.6;">${content}</div>`,
        icon: "info",
        confirmButtonText: "Understood",
        confirmButtonColor: "var(--primary)",
        background: isDark ? "#1e293b" : "#ffffff",
        color: isDark ? "#f8fafc" : "#2d3436",
        width: "600px"
    });
}
// --- Feedback System ---
function openFeedbackModal() {
    document.getElementById("feedback-text").value = "";
    document.getElementById("feedbackModal").style.display = "flex";
}

async function submitFeedback() {
    const type = document.getElementById("feedback-type").value;
    const text = document.getElementById("feedback-text").value.trim();

    if (!text) {
        Swal.fire(
            "Empty Field",
            "Please provide your feedback details before submitting.",
            "warning"
        );
        return;
    }

    if (currentUser) {
        try {
            // Firebase mein 'feedbacks' naam ka alag collection banega
            await db.collection("feedbacks").add({
                uid: currentUser.uid,
                email: currentUser.email,
                type: type,
                message: text,
                timestamp: firebase.firestore.FieldValue.serverTimestamp()
            });

            closeModal("feedbackModal");
            Swal.fire(
                "Thank You! 💖",
                "Your feedback has been successfully submitted to our team.",
                "success"
            );
        } catch (error) {
            console.error("Feedback Error: ", error);
            Swal.fire(
                "Error",
                "Failed to send feedback. Please check your connection.",
                "error"
            );
        }
    } else {
        Swal.fire(
            "Authentication Required",
            "Please log in to submit feedback.",
            "info"
        );
    }
}

// --- Settings Extra Features (Password & Share) ---

// 1. Password Reset Function
function resetPassword() {
    if (currentUser) {
        // Firebase automatically email par password reset link bhej dega
        firebase
            .auth()
            .sendPasswordResetEmail(currentUser.email)
            .then(() => {
                Swal.fire(
                    "Reset Link Sent! 📧",
                    "A password reset link has been sent to your email. Please check your inbox and spam folder.",
                    "success"
                );
            })
            .catch(error => {
                Swal.fire("Oops!", error.message, "error");
            });
    }
}
// 2. Login screen ke liye (Jab user login na ho aur password bhool jaye)
function resetPasswordFromLogin() {
    const email = document.getElementById("auth-email").value.trim();

    if (!email) {
        Swal.fire(
            "Email Required",
            "Please enter your email address in the box above to reset your password.",
            "info"
        );
        return;
    }

    firebase
        .auth()
        .sendPasswordResetEmail(email)
        .then(() => {
            // NAYA: Smart aur detailed popup jo user ko exact steps batayega
            Swal.fire({
                title: "Link Sent! 📧",
                html: `We have sent a password reset link to <strong>${email}</strong>.<br><br>Please check your inbox (and Spam folder). Click the link to set a new password, then come back here to log in.`,
                icon: "success"
            });
        })
        .catch(err => {
            // Agar email galat hai ya account nahi hai toh saaf error aayega
            Swal.fire("Error", err.message, "error");
        });
}

function showSyncing() {
    const ind = document.getElementById("sync-indicator");
    if (ind)
        ind.innerHTML =
            '<span class="material-icons-round" style="font-size: 14px; color: var(--warning); animation: spin 1s linear infinite;">sync</span> Saving...';
    setTimeout(() => {
        if (ind)
            ind.innerHTML =
                '<span class="material-icons-round" style="font-size: 14px; color: var(--success);">cloud_done</span> Saved';
    }, 1500);
}

// 2. Share App Function (Native Web Share API)
function shareApp() {
    const shareData = {
        title: "TaiyariTrack",
        text: "Check out my study tracking app - TaiyariTrack! Manage your syllabus, use the focus timer, and track your analytics all in one place.",
        url: window.location.origin
    };

    if (navigator.share) {
        navigator
            .share(shareData)
            .catch(error => console.log("Sharing dismissed", error));
    } else {
        navigator.clipboard.writeText(window.location.origin);
        Swal.fire(
            "Link Copied! 🔗",
            "The app link has been copied to your clipboard. Share it with your friends!",
            "success"
        );
    }
}

// --- PWA Install Logic ---
let deferredPrompt;
window.addEventListener("beforeinstallprompt", e => {
    // Chrome ka default prompt rokein
    e.preventDefault();
    deferredPrompt = e;
    // Apna custom button dikhayein
    const installBtn = document.getElementById("install-app-btn");
    if (installBtn) installBtn.style.display = "flex";
});

function installTaiyariTrack() {
    if (deferredPrompt) {
        deferredPrompt.prompt();
        deferredPrompt.userChoice.then(choiceResult => {
            if (choiceResult.outcome === "accepted") {
                console.log("User accepted the install prompt");
                document.getElementById("install-app-btn").style.display =
                    "none";
            }
            deferredPrompt = null;
        });
    }
}
// --- App Guide (How to Use) ---
function showAppGuide() {
    const isDark =
        document.documentElement.getAttribute("data-theme") === "dark";
    Swal.fire({
        // Title with Rocket Icon
        title: '<strong style="display: flex; align-items: center; justify-content: center; gap: 8px;"><span class="material-icons-round" style="color: var(--primary);">rocket_launch</span> How to use TaiyariTrack</strong>',
        html: `
            <div style="text-align: left; font-size: 0.9rem; line-height: 1.6;">
                
                <div style="display: flex; gap: 12px; margin-bottom: 12px;">
                    <span class="material-icons-round" style="color: var(--primary);">menu_book</span>
                    <div><strong>Syllabus Tracker:</strong><br><span style="color: var(--text-light);">Add your subjects and chapters. Tick them off to update your Overall Progress automatically.</span></div>
                </div>
                
                <hr style="border: 0; border-top: 1px dashed var(--border-color); margin: 12px 0;">
                
                <div style="display: flex; gap: 12px; margin-bottom: 12px;">
                    <span class="material-icons-round" style="color: var(--warning);">task_alt</span>
                    <div><strong>Daily Planner:</strong><br><span style="color: var(--text-light);">Set your daily goals. High priority tasks stay on top. Check them off to build your Heatmap streak.</span></div>
                </div>
                
                <hr style="border: 0; border-top: 1px dashed var(--border-color); margin: 12px 0;">
                
                <div style="display: flex; gap: 12px; margin-bottom: 12px;">
                    <span class="material-icons-round" style="color: var(--danger);">timer</span>
                    <div><strong>Focus Timer:</strong><br><span style="color: var(--text-light);">Start the Pomodoro timer. When the timer finishes, it adds directly to your Total Study Hours.</span></div>
                </div>
                
                <hr style="border: 0; border-top: 1px dashed var(--border-color); margin: 12px 0;">
                
                <div style="display: flex; gap: 12px;">
                    <span class="material-icons-round" style="color: var(--success);">bar_chart</span>
                    <div><strong>Analytics:</strong><br><span style="color: var(--text-light);">Your Dashboard and Analytics page will automatically calculate your strengths based on the syllabus you complete!</span></div>
                </div>

            </div>
        `,
        background: isDark ? "#1e293b" : "#ffffff",
        color: isDark ? "#f8fafc" : "#2d3436",
        confirmButtonText: "Got it!",
        confirmButtonColor: "var(--primary)"
    });
}

// --- Init on Load ---
document.addEventListener("DOMContentLoaded", () => {
    // Theme setup
    const savedTheme = localStorage.getItem("theme") || "light";
    document.documentElement.setAttribute("data-theme", savedTheme);
    const toggle = document.getElementById("dark-mode-toggle");
    if (toggle) toggle.checked = savedTheme === "dark";
    // Safety check: Agar 4 second tak loader na hate toh force hide kar do
    setTimeout(() => {
        const loader = document.getElementById("loader");
        if (loader && loader.style.display !== "none") {
            loader.style.opacity = "0";
            setTimeout(() => (loader.style.display = "none"), 500);
        }
    }, 4000);

    // Enter key se Login hona
    const passInput = document.getElementById("auth-pass");
    if (passInput) {
        passInput.addEventListener("keypress", function (event) {
            if (event.key === "Enter") handleAuth();
        });
    }

    const fInput = document.getElementById("setting-focus-time");
    const bInput = document.getElementById("setting-break-time");
    if (fInput) fInput.value = customFocusTime;
    if (bInput) bInput.value = customBreakTime;

    // Naye functions yahan call kiye hain:
    loadDailyQuote();
    setInterval(updateCountdown, 1000); // 1 second mein update hoga
    updateCountdown();
    generateActivityHeatmap();

    // 👇 Footer ka saal yahan update karein (Inside the block)
    const yearEl = document.getElementById("current-year");
    if (yearEl) {
        yearEl.innerText = new Date().getFullYear();
    }

    // Initial page
    showPage("dashboard");
});
