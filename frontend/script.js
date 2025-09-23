// The base URL for our backend API
const API_BASE_URL = 'http://localhost:3000';
const token = localStorage.getItem('authToken');

// --- Global Variables & Constants ---
let expensesCache = []; // A cache to hold the expenses, to avoid re-fetching constantly
let categoryChart = null,
    spendingLineChart = null,
    categoryBarChart = null;
const CATEGORIES = [
    "Food",
    "Transport",
    "Shopping",
    "Utilities",
    "Entertainment",
    "Health",
    "Other",
];

// NEW Professional Chart Color Palette
const CHART_COLORS = [
    "#34568B",
    "#28A745",
    "#FFC107",
    "#6C757D",
    "#17A2B8",
    "#DC3545",
    "#FD7E14",
];

$(document).ready(function () {
    // 1. Protect the route: Check for auth token
    if (!token) {
        window.location.href = 'login.html';
        return;
    }

    // 2. Initial setup
    initializeUI();
    addEventListeners();
    fetchAndDisplayExpenses(); // Initial data fetch
});

// --- API Communication ---

async function apiRequest(endpoint, method = 'GET', body = null) {
    const options = {
        method,
        headers: {
            'Content-Type': 'application/json',
            'Authorization': `Bearer ${token}`
        }
    };
    if (body) {
        options.body = JSON.stringify(body);
    }

    const response = await fetch(`${API_BASE_URL}${endpoint}`, options);

    if (!response.ok) {
        if (response.status === 401 || response.status === 403) {
            // If token is invalid/expired, log out the user
            localStorage.removeItem('authToken');
            window.location.href = 'login.html';
        }
        const errorData = await response.json();
        throw new Error(errorData.message || `API request failed with status ${response.status}`);
    }

    // For DELETE requests, there might not be a JSON body to parse
    if (method === 'DELETE') {
        return;
    }
    return response.json();
}

async function fetchAndDisplayExpenses() {
    try {
        expensesCache = await apiRequest('/api/expenses');
        expensesCache.sort((a, b) => new Date(b.date) - new Date(a.date));
        displayExpenses();
        updateDashboard();
    } catch (error) {
        console.error('Failed to fetch expenses:', error);
        alert(error.message);
    }
}


// --- Event Handlers ---

async function handleExpenseFormSubmit(e) {
    e.preventDefault();
    const expenseId = $("#expense-id").val();

    const expenseData = {
        description: $("#expense-description").val(),
        amount: parseFloat($("#expense-amount").val()),
        category: $("#expense-category").val(),
        source: $("#expense-source").val(),
        date: $("#expense-date").val(),
    };

    try {
        if (expenseId) {
            // Editing existing expense
            await apiRequest(`/api/expenses/${expenseId}`, 'PUT', expenseData);
        } else {
            // Adding new expense
            await apiRequest('/api/expenses', 'POST', expenseData);
        }
        $("#addExpenseModal").modal("hide");
        fetchAndDisplayExpenses(); // Re-fetch all data to show changes
    } catch (error) {
        console.error('Failed to save expense:', error);
        alert(error.message);
    }
}

function handleEditClick() {
    const expenseId = $(this).data("id");
    const expense = expensesCache.find(ex => ex.id === expenseId);
    if (!expense) return;

    resetExpenseForm();
    $("#expense-modal-title").text("Edit Expense");
    $("#expense-submit-btn").text("Save Changes");
    $("#expense-id").val(expense.id);
    $("#expense-description").val(expense.description);
    $("#expense-amount").val(expense.amount);
    $("#expense-date").val(new Date(expense.date).toISOString().split("T")[0]); // Format date correctly
    $("#expense-category").val(expense.category);
    $("#expense-source").val(expense.source);

    $("#expense-recurring-check").parent().hide();
    $("#addExpenseModal").modal("show");
}

async function handleDeleteClick() {
    if (!confirm("Are you sure you want to delete this expense?")) return;
    const expenseId = $(this).data("id");

    try {
        await apiRequest(`/api/expenses/${expenseId}`, 'DELETE');
        fetchAndDisplayExpenses(); // Re-fetch all data to show changes
    } catch (error) {
        console.error('Failed to delete expense:', error);
        alert(error.message);
    }
}

// --- Initializers ---
function initializeUI() {
    // Populate category dropdowns
    const categoryOptions = CATEGORIES.map(c => `<option value="${c}">${c}</option>`).join("");
    $("#expense-category").html('<option value="" disabled selected>Select a category</option>' + categoryOptions);
    $("#filter-category").append(categoryOptions);

    //set initial theme
    const savedTheme = localStorage.getItem("theme") || "light";
    $("html").attr("data-bs-theme", savedTheme);
    $("#theme-switcher").prop("checked", savedTheme === "dark");
    updateThemeIcons(savedTheme);

    // Set default dates
    $("#expense-date").val(new Date().toISOString().split("T")[0]);
    const today = new Date();
    const firstDayOfMonth = new Date(
        today.getFullYear(),
        today.getMonth(),
        1
    )
        .toISOString()
        .split("T")[0];
    $("#report-start-date").val(firstDayOfMonth);
    $("#report-end-date").val(today.toISOString().split("T")[0]);
}

function addEventListeners() {
    // Navigation
    $("#nav-dashboard").on("click", () => switchView("dashboard"));
    $("#nav-reports").on("click", () => switchView("reports"));

    // Theme
    $("#theme-switcher").on("change", handleThemeChange);

    // Forms
    $("#expense-form").on("submit", handleExpenseFormSubmit);
    $("#budget-form").on("submit", handleBudgetFormSubmit);

    // Modals
    $("#expense-recurring-check").on("change", (e) =>
        $("#recurring-options").toggleClass("d-none", !e.target.checked)
    );

    // Filters & Actions
    $("#filter-category, #filter-source, #filter-keyword").on(
        "change keyup",
        displayExpenses
    );

    // Add logout listener
    $("#logout-btn").on("click", () => {
        localStorage.removeItem('authToken');
        window.location.href = 'login.html';
    });

    $("#reset-filters-btn").on("click", resetFilters);
    $("#export-csv-btn").on("click", exportToCSV);
    $("#generate-report-btn").on("click", updateReports);

    // Event Delegation for dynamic content
    $("#expense-list-container").on(
        "click",
        ".edit-expense-btn",
        handleEditClick
    );
    $("#expense-list-container").on(
        "click",
        ".delete-expense-btn",
        handleDeleteClick
    );
    $("#recurring-list-container").on(
        "click",
        ".delete-recurring-btn",
        handleDeleteRecurringClick
    );
    $("#generate-report-btn").on("click", updateReports);

    // ADD/UPDATE these listeners for the recurring modal
    $('#recurringExpensesModal').on('show.bs.modal', displayRecurringExpenses);
    $("#recurring-list-container").on("click", ".delete-recurring-btn", handleDeleteRecurringClick);

    // ADD THIS LOGOUT LISTENER
    $("#logout-btn").on("click", () => {
        // Remove the token from storage
        localStorage.removeItem('authToken');
        // Redirect to the login page
        window.location.href = 'login.html';
    });

    $("#add-new-expense-btn").on("click", resetExpenseForm);
}

// --- View & Theme Management ---
function switchView(view) {
    $(".nav-link").removeClass("active");
    if (view === "dashboard") {
        $("#dashboard-section").removeClass("d-none");
        $("#reports-section").addClass("d-none");
        $("#nav-dashboard").addClass("active");
    } else { // This is the "reports" view
        $("#dashboard-section").addClass("d-none");
        $("#reports-section").removeClass("d-none");
        $("#nav-reports").addClass("active");

        // Automatically generate the report when switching to the view
        updateReports();
    }
}

function handleThemeChange() {
    const isChecked = $(this).is(":checked");
    const theme = isChecked ? "dark" : "light";
    $("html").attr("data-bs-theme", theme);
    localStorage.setItem("theme", theme);
    updateThemeIcons(theme);
    updateAllCharts();
}

function updateThemeIcons(theme) {
    $("#theme-icon-moon").toggle(theme === "light");
    $("#theme-icon-sun").toggle(theme === "dark");
}

// --- LocalStorage Functions ---
const getFromLS = (key) => JSON.parse(localStorage.getItem(key)) || [];
const saveToLS = (key, data) =>
    localStorage.setItem(key, JSON.stringify(data));
const getBudget = () =>
    parseFloat(localStorage.getItem("monthlyBudget")) || 0;
const saveBudget = (amount) =>
    localStorage.setItem("monthlyBudget", amount);

// --- Core Logic: Expenses ---
// Replace this entire function in script.js
async function handleExpenseFormSubmit(e) {
    e.preventDefault();
    const expenseId = $("#expense-id").val();
    const isRecurring = $("#expense-recurring-check").is(":checked");

    // This block handles UPDATING a regular expense and then exits.
    if (expenseId) {
        const expenseData = {
            description: $("#expense-description").val(),
            amount: parseFloat($("#expense-amount").val()),
            category: $("#expense-category").val(),
            source: $("#expense-source").val(),
            date: $("#expense-date").val(),
        };
        try {
            await apiRequest(`/api/expenses/${expenseId}`, 'PUT', expenseData);
        } catch (error) {
            console.error('Failed to update expense:', error);
            alert(error.message);
        }
        $("#addExpenseModal").modal("hide");
        fetchAndDisplayExpenses();
        return;
    }

    // This block handles CREATING a new expense (either regular or recurring)
    try {
        if (isRecurring) {
            // --- IF RECURRING IS CHECKED ---
            const recurringData = {
                description: $("#expense-description").val(),
                amount: parseFloat($("#expense-amount").val()),
                category: $("#expense-category").val(),
                source: $("#expense-source").val(),
                frequency: $("#expense-frequency").val(),
                start_date: $("#expense-date").val() // Use the date field as the start date
            };
            await apiRequest('/api/recurring', 'POST', recurringData);
        } else {
            // --- IF RECURRING IS NOT CHECKED ---
            const expenseData = {
                description: $("#expense-description").val(),
                amount: parseFloat($("#expense-amount").val()),
                category: $("#expense-category").val(),
                source: $("#expense-source").val(),
                date: $("#expense-date").val(),
            };
            await apiRequest('/api/expenses', 'POST', expenseData);
        }
        
        $("#addExpenseModal").modal("hide");
        fetchAndDisplayExpenses(); // Refresh the main dashboard list

    } catch (error) {
        console.error('Failed to save expense:', error);
        alert(error.message);
    }
}

function handleEditClick() {
    console.log("1. Edit handler started.");
    const expenseId = $(this).data("id");
    console.log("2. Captured expense ID:", expenseId);

    if (!expenseId) {
        console.error("3. Edit failed: expenseId is undefined.");
        return;
    }

    const expense = expensesCache.find(ex => ex.id === expenseId);
    console.log("4. Found expense in cache:", expense);

    if (!expense) {
        console.error("5. Edit failed: Expense not found in cache for ID:", expenseId);
        return;
    }

    // If we get here, everything is working for edit.
    console.log("6. Populating modal for editing.");
    resetExpenseForm();
    $("#expense-modal-title").text("Edit Expense");
    $("#expense-submit-btn").text("Save Changes");
    $("#expense-id").val(expense.id);
    $("#expense-description").val(expense.description);
    $("#expense-amount").val(expense.amount);
    $("#expense-date").val(new Date(expense.date).toISOString().split("T")[0]);
    $("#expense-category").val(expense.category);
    $("#expense-source").val(expense.source);

    $("#expense-recurring-check").parent().hide();
    $("#addExpenseModal").modal("show");
}

async function handleDeleteClick() {
    const expenseId = $(this).data("id");
    console.log("1. Delete handler started for ID:", expenseId);

    if (!confirm("Are you sure you want to delete this expense?")) {
        console.log("2. Deletion cancelled by user.");
        return;
    }

    console.log("3. Confirmation passed. Entering try block...");
    try {
        console.log("4. About to call apiRequest for DELETE...");
        await apiRequest(`/api/expenses/${expenseId}`, 'DELETE');
        console.log("5. apiRequest for DELETE finished successfully.");

        fetchAndDisplayExpenses();
    } catch (error) {
        console.error("6. --- DELETE API ERROR ---", error);
        alert("Error during deletion: " + error.message);
    }
}

// --- Core Logic: Recurring Expenses ---
async function processRecurringExpenses() {
    let recurring = getFromLS("recurringExpenses");
    let expenses = getFromLS("expenses");
    let hasChanges = false;

    recurring.forEach((item) => {
        let lastAdded = item.lastAdded
            ? new Date(item.lastAdded)
            : new Date(item.startDate);
        let nextDueDate = new Date(lastAdded);

        const advanceDate = (date, frequency) => {
            if (frequency === "monthly") date.setMonth(date.getMonth() + 1);
            else if (frequency === "weekly") date.setDate(date.getDate() + 7);
            else if (frequency === "yearly")
                date.setFullYear(date.getFullYear() + 1);
        };

        advanceDate(nextDueDate, item.frequency);

        while (nextDueDate <= new Date()) {
            hasChanges = true;
            const newExpense = {
                ...item,
                date: nextDueDate.toISOString().split("T")[0],
                id: Date.now() + Math.random(),
            };
            delete newExpense.frequency;
            delete newExpense.lastAdded;
            delete newExpense.startDate;
            expenses.push(newExpense);
            item.lastAdded = newExpense.date;
            advanceDate(nextDueDate, item.frequency);
        }
    });

    if (hasChanges) {
        saveToLS("recurringExpenses", recurring);
        saveToLS(
            "expenses",
            expenses.sort((a, b) => new Date(b.date) - new Date(a.date))
        );
    }
}

// Replace the old function in script.js
async function displayRecurringExpenses() {
    const container = $("#recurring-list-container");
    try {
        const recurringItems = await apiRequest('/api/recurring');
        
        if (recurringItems.length === 0) {
            container.html('<p class="text-center text-muted">No recurring expenses found.</p>');
            return;
        }

        const listHTML = recurringItems.map(item => `
            <div class="d-flex justify-content-between align-items-center p-2 border-bottom">
                <div>
                    <strong class="d-block">${item.description}</strong>
                    <small class="text-muted">₹${parseFloat(item.amount).toFixed(2)} - ${item.category} - Every ${item.frequency.replace('ly', '')}</small>
                </div>
                <button class="btn btn-outline-danger btn-sm delete-recurring-btn" data-id="${item.id}">
                    <i class="fas fa-trash"></i>
                </button>
            </div>
        `).join("");

        container.html(listHTML);

    } catch (error) {
        console.error("Failed to fetch recurring expenses:", error);
        container.html('<p class="text-center text-danger">Could not load recurring expenses.</p>');
    }
}

// Add this new function to script.js
async function handleDeleteRecurringClick() {
    if (!confirm("Are you sure? This will stop future automatic expenses.")) return;
    
    const recurringId = $(this).data("id");
    
    try {
        await apiRequest(`/api/recurring/${recurringId}`, 'DELETE');
        // Refresh the list after deleting
        displayRecurringExpenses();
    } catch (error) {
        console.error('Failed to delete recurring expense:', error);
        alert('Could not delete the item.');
    }
}

// --- UI Update & Display ---
function displayExpenses() {
    const container = $("#expense-list-container");
    const catFilter = $("#filter-category").val();
    const srcFilter = $("#filter-source").val();
    const keyFilter = $("#filter-keyword").val().toLowerCase();

    const filtered = expensesCache.filter(ex =>
        (catFilter === "all" || ex.category === catFilter) &&
        (srcFilter === "all" || ex.source === srcFilter) &&
        ex.description.toLowerCase().includes(keyFilter)
    );

    if (filtered.length === 0) {
        container.html('<div class="empty-state" style="border:none; padding: 2rem;"><i class="fas fa-search-dollar"></i><p>No expenses found.</p></div>');
        return;
    }

    const tableRows = filtered.map(ex => `
        <tr>
            <td>${new Date(ex.date).toLocaleDateString()}</td>
            <td>
                <strong class="d-block">${ex.description}</strong>
                <small class="text-muted">${ex.source}</small>
            </td>
            <td><span class="badge">${ex.category}</span></td>
            <td class="text-end fw-bold">₹${parseFloat(ex.amount).toFixed(2)}</td>
            <td class="text-center">
                <button class="btn btn-outline-primary btn-sm edit-expense-btn" data-id="${ex.id}"><i class="fas fa-edit"></i></button>
                <button class="btn btn-outline-danger btn-sm delete-expense-btn" data-id="${ex.id}"><i class="fas fa-trash-alt"></i></button>
            </td>
        </tr>
    `).join("");

    container.html(`
        <div class="table-responsive">
            <table class="table table-hover align-middle">
                <thead><tr><th>Date</th><th>Description/Source</th><th>Category</th><th class="text-end">Amount</th><th class="text-center">Actions</th></tr></thead>
                <tbody>${tableRows}</tbody>
            </table>
        </div>
    `);
}


function updateDashboard() {
    // Note: Budget logic still needs to be moved to the backend
    const budget = parseFloat(localStorage.getItem("monthlyBudget")) || 0;

    // --- ROBUST DATE FILTERING ---
    const now = new Date();
    // Get the current month in YYYY-MM format (e.g., "2025-09")
    const currentMonthStr = now.getFullYear() + '-' + String(now.getMonth() + 1).padStart(2, '0');

    const monthExpenses = expensesCache.filter(ex =>
        // Compare the first 7 characters of the date string
        ex.date.substring(0, 7) === currentMonthStr
    );
    // --- END OF FIX ---

    const totalMonthExpense = monthExpenses.reduce((sum, ex) => sum + parseFloat(ex.amount), 0);
    $("#total-expenses").text(`₹${totalMonthExpense.toFixed(2)}`);

    const remaining = budget - totalMonthExpense;
    const percentage = budget > 0 ? (totalMonthExpense / budget) * 100 : 0;
    $("#budget-total").text(`/ ₹${budget.toFixed(2)}`);
    $("#budget-remaining").text(`₹${remaining.toFixed(2)}`).removeClass("text-danger");
    if (remaining < 0) $("#budget-remaining").addClass("text-danger");
    const progressBar = $("#budget-progress-bar");
    progressBar.css("width", `${Math.min(percentage, 100)}%`).removeClass("bg-success bg-warning bg-danger");
    if (percentage > 100) progressBar.addClass("bg-danger");
    else if (percentage > 75) progressBar.addClass("bg-warning");
    else progressBar.addClass("bg-success");

    renderPieChart(monthExpenses);
    // displayRecurringExpenses(); // This might need to be called elsewhere if it exists
}

async function updateReports() {
    const startDate = $("#report-start-date").val();
    const endDate = $("#report-end-date").val();

    if (!startDate || !endDate) {
        // Don't show an alert when the page first loads, just return silently.
        return;
    }

    try {
        // Call the new report-specific endpoint with the dates as query parameters
        const reportData = await apiRequest(`/api/expenses/report?startDate=${startDate}&endDate=${endDate}`);

        // Pass the fetched data directly to your chart-rendering functions
        renderSpendingLineChart(reportData);
        renderCategoryBarChart(reportData);

    } catch (error) {
        console.error('Failed to generate report:', error);
        alert("Could not generate the report. Please try again.");
    }
}

// --- Charting ---
function renderPieChart(data) {
    const ctx = document.getElementById("categoryPieChart").getContext("2d");
    const categoryTotals = data.reduce((acc, ex) => {
        acc[ex.category] = (acc[ex.category] || 0) + parseFloat(ex.amount);
        return acc;
    }, {});

    const chartData = {
        labels: Object.keys(categoryTotals),
        datasets: [{
            data: Object.values(categoryTotals),
            backgroundColor: CHART_COLORS,
            borderColor: $("html").attr("data-bs-theme") === "dark" ? "var(--theme-card-bg)" : "var(--theme-card-bg)",
        }],
    };

    if (categoryChart) categoryChart.destroy();
    categoryChart = new Chart(ctx, {
        type: "doughnut",
        data: chartData,
        // Pass the chart type to the options function
        options: getChartOptions('doughnut'),
    });
}

function renderSpendingLineChart(data) {
    const ctx = document
        .getElementById("spending-line-chart")
        .getContext("2d"); // <-- Corrected to '2d'
    const spendingByDate = data.reduce((acc, ex) => {
        const date = ex.date;
        acc[date] = (acc[date] || 0) + ex.amount;
        return acc;
    }, {});

    const sortedDates = Object.keys(spendingByDate).sort(
        (a, b) => new Date(a) - new Date(b)
    );

    const chartData = {
        labels: sortedDates,
        datasets: [
            {
                label: "Daily Spending",
                data: sortedDates.map((date) => spendingByDate[date]),
                borderColor: "var(--theme-primary)",
                tension: 0.1,
                fill: false,
            },
        ],
    };

    if (spendingLineChart) spendingLineChart.destroy();
    spendingLineChart = new Chart(ctx, {
        type: "line",
        data: chartData,
        options: getChartOptions(true),
    });
}

function renderCategoryBarChart(data) {
    const ctx = document
        .getElementById("category-bar-chart")
        .getContext("2d");
    // NEW ROBUST CODE
    const categoryTotals = data.reduce((acc, ex) => {
        // This new line removes any character that isn't a number, decimal, or minus sign.
        const cleanAmount = parseFloat(String(ex.amount).replace(/[^0-9.-]+/g, ""));

        // Add the cleaned amount to the total. If it's still invalid, add 0.
        acc[ex.category] = (acc[ex.category] || 0) + (cleanAmount || 0);
        return acc;
    }, {});

    const chartData = {
        labels: Object.keys(categoryTotals),
        datasets: [
            {
                label: "Total Spending by Category",
                data: Object.values(categoryTotals),
                backgroundColor: CHART_COLORS, // Use full palette for bars
            },
        ],
    };

    if (categoryBarChart) categoryBarChart.destroy();
    categoryBarChart = new Chart(ctx, {
        type: "bar",
        data: chartData,
        // Pass the chart type to the options function
        options: getChartOptions('bar'),
    });
}

function getChartOptions(chartType = 'bar') { // Add a chartType parameter
    const isDark = $("html").attr("data-bs-theme") === "dark";
    const textColor = isDark ? "var(--theme-text)" : "var(--theme-text-muted)";
    const gridColor = isDark ? "var(--theme-border)" : "var(--theme-border)";

    const options = {
        responsive: true,
        maintainAspectRatio: false,
        plugins: {
            legend: {
                labels: {
                    color: textColor,
                    font: { family: "'Inter', sans-serif" },
                },
                position: "bottom",
            },
            tooltip: {
                bodyFont: { family: "'Inter', sans-serif" },
                titleFont: { family: "'Inter', sans-serif" },
            },
        },
    };

    // ONLY add scales if it's NOT a pie or doughnut chart
    if (chartType !== 'doughnut' && chartType !== 'pie') {
        options.scales = {
            y: {
                ticks: {
                    color: textColor,
                    font: { family: "'Inter', sans-serif" },
                },
                grid: { color: gridColor },
            },
            x: {
                ticks: {
                    color: textColor,
                    font: { family: "'Inter', sans-serif" },
                },
                grid: { color: "transparent" },
            },
        };
    }

    // Additional logic for time series can be added here if needed
    if (chartType === 'line') {
        if (!options.scales) options.scales = {};
        if (!options.scales.x) options.scales.x = {};
        options.scales.x.type = 'time';
        options.scales.x.time = { unit: 'day' };
    }


    return options;
}

function updateAllCharts() {
    updateDashboard();
    if (!$("#reports-section").hasClass("d-none")) updateReports();
}

// --- Utility & Helper Functions ---
function resetExpenseForm() {
    $("#expense-form")[0].reset();
    $("#expense-id").val("");
    $("#expense-modal-title").text("Add New Expense");
    $("#expense-submit-btn").text("Add Expense");
    $("#expense-date").val(new Date().toISOString().split("T")[0]);
    $("#expense-recurring-check").parent().show();
    $("#recurring-options").addClass("d-none");
}

function handleBudgetFormSubmit(e) {
    e.preventDefault();
    saveBudget(parseFloat($("#budget-amount").val()));
    $("#budgetModal").modal("hide");
    updateDashboard();
}

function resetFilters() {
    $("#filter-category").val("all");
    $("#filter-source").val("all");
    $("#filter-keyword").val("");
    displayExpenses();
}

function exportToCSV() {
    const expenses = getFromLS("expenses");
    if (expenses.length === 0) {
        alert("No expenses to export.");
        return;
    }
    const headers = "ID,Date,Description,Amount,Category,Source\n";
    const rows = expenses
        .map(
            (ex) =>
                `${ex.id},${ex.date},"${ex.description.replace(/"/g, '""')}",${ex.amount
                },${ex.category},${ex.source}`
        )
        .join("\n");

    const csvContent = headers + rows;
    const blob = new Blob([csvContent], {
        type: "text/csv;charset=utf-8;",
    });
    const link = document.createElement("a");
    const url = URL.createObjectURL(blob);
    link.setAttribute("href", url);
    link.setAttribute(
        "download",
        `expenses_${new Date().toISOString().split("T")[0]}.csv`
    );
    link.style.visibility = "hidden";
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
}

