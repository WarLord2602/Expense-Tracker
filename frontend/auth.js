const signupForm = document.getElementById('signup-form');
const loginForm = document.getElementById('login-form');
const errorMessageDiv = document.getElementById('error-message');

// The base URL for our backend API
const API_BASE_URL = 'http://localhost:3000';

// Function to display error messages
const displayError = (message) => {
    errorMessageDiv.textContent = message;
    errorMessageDiv.classList.remove('d-none');
};

// Handle Signup Form Submission
if (signupForm) {
    signupForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorMessageDiv.classList.add('d-none'); // Hide previous errors

        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;

        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/signup`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });

            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.message || 'Signup failed');
            }

            // On successful signup, redirect to the login page
            window.location.href = 'login.html';

        } catch (error) {
            displayError(error.message);
        }
    });
}

// Handle Login Form Submission
if (loginForm) {
    loginForm.addEventListener('submit', async (e) => {
        e.preventDefault();
        errorMessageDiv.classList.add('d-none'); // Hide previous errors

        const email = document.getElementById('email').value;
        const password = document.getElementById('password').value;

        try {
            const response = await fetch(`${API_BASE_URL}/api/auth/login`, {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify({ email, password }),
            });
            
            if (!response.ok) {
                const errorData = await response.json();
                throw new Error(errorData.message || 'Login failed');
            }
            
            const data = await response.json();

            // Store the token and redirect to the main app
            localStorage.setItem('authToken', data.token);
            window.location.href = 'index.html'; // Your main expense tracker page

        } catch (error) {
            displayError(error.message);
        }
    });
}