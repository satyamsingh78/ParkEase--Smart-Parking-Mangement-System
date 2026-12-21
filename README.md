# ParkEase — Smart Parking Management System

A complete full-stack Vehicle Parking Management Web Application featuring an independently scrollable navigation sidebar, separate Customer and Administrator portals, customer self-registration, automatic live parking fee calculation & checkout, downloadable PDF receipts for individual vehicles, light & dark themes, responsive design, and strict Role-Based Access Control (RBAC).

## Key Features
- **Scrollable Sidebar & Responsive Layout**: Dark navy ParkEase workspace sidebar with independent smooth scrolling (`overflow-y: auto`), Quick Guide card, profile/logout footer, and mobile slide-out drawer.
- **Separate Customer & Administrator Login**: Dedicated authentication tabs with role verification so Admin and Customer accounts sign into their respective portals.
- **Customer Registration**: Self-service registration form (Full Name, Email, Mobile, optional Default Vehicle Plate, Password) with secure `scrypt` password hashing.
- **Customer-Specific Parking History**: Customers only view their own active vehicles, parking history, total spending, and receipts.
- **Downloadable PDF Receipts**: Generate and download real `.pdf` receipts (and printable tickets) for every individual vehicle transaction—works 100% offline with zero external CDN dependencies.
- **Automatic Fee Calculation & Checkout**: Real-time elapsed time & fee calculation (rounded up to the next full hour, minimum 1 hour) with checkout confirmation summary.
- **Light & Dark Themes**: One-click theme toggle persisted across sessions.
- **Role-Based Access Control (RBAC)**: Strict frontend and backend enforcement—only Administrators can access Reports & Settings, edit facility hourly rates, view all customers/vehicles, export full CSVs, or reset demo records.

## Quick Start (Recommended — Full-Stack Mode)
Requires **Node.js 16+** (no `npm install` needed — zero external dependencies!):

```bash
cd parkease-smart-parking
npm start
```
Then open **http://localhost:3000** in your browser.

### Instant Static Mode (No Server Needed)
You can also double-click `public/index.html` directly in any modern browser. The app automatically detects `file://` mode and runs with a built-in `localStorage` backend so every feature (auth, registration, RBAC, auto-billing, PDF receipts, themes) still works seamlessly.

## Demo Credentials
| Role | Email | Password |
| :--- | :--- | :--- |
| **Administrator** | `admin@parkease.com` | `admin123` |
| **Customer (Rakesh Kumar)** | `rakesh@example.com` | `customer123` |
| **Customer (Priya Sharma)** | `priya@example.com` | `customer123` |

## Project Structure
```text
parkease-smart-parking/
├── package.json
├── README.md
├── server.js               # Node.js HTTP REST API, RBAC middleware, scrypt auth, JSON DB
├── data/
│   └── database.json       # Auto-created persistent data store
└── public/
    ├── index.html          # Semantic SPA layout (Auth screen, Dashboard, Modals)
    ├── css/
    │   └── styles.css      # Light & Dark themes, scrollable sidebar, responsive styles
    └── js/
        ├── api.js          # Dual-mode API layer (REST API + automatic localStorage fallback)
        ├── pdf-receipt.js  # Pure-JS offline PDF receipt generator + print layout
        └── app.js          # Application state, RBAC router, charts, billing & UI controller
```
