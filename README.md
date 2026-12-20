# MMM Cottage — Property Management System

A browser-based property-management application designed to support day-to-day cottage operations.

## Overview

MMM Cottage brings common accommodation workflows into one interface. The application is organized as JavaScript modules with a client-side router and a shared state store.

## Features

- **Home:** operational overview and daily check-in / check-out information.
- **Rooms:** room records and room settings.
- **Bookings:** regular bookings and pre-bookings, status filters, search, booking details, cancellation, check-in and check-out workflows.
- **Customers:** customer records and history.
- **Expenses and partners:** operating expense and partner-related records.
- **Reports:** reporting views and export functionality.
- **Invoices:** invoice-related workflows and PDF output.
- **Settings:** business settings, logo and UPI QR configuration, backup and restore workflows.

## Technology

- HTML5 and CSS3
- JavaScript (ES modules)
- Google Apps Script backend integration
- Google Sheets-backed data workflow
- Chart.js for charts
- SheetJS for spreadsheet export
- jsPDF and html2canvas for PDF generation

## Project structure

```text
MMM_Cottage/
├── index.html
├── css/
├── js/
│   ├── app.js
│   ├── api/
│   ├── components/
│   ├── modules/
│   ├── state/
│   └── utils/
└── apps-script/
```

The exact folder contents may evolve as the project develops.

## Run locally

1. Clone this repository.
2. Open the project directory in a terminal.
3. Serve the directory using a local static web server. ES modules should not be launched directly from a `file://` URL.
4. Configure a suitable Apps Script deployment and backend settings before connecting real data.
5. Open the local server URL in a modern browser.

## Configuration and security

The frontend communicates with a Google Apps Script service. **Do not treat values embedded in browser JavaScript as secrets.** Before using this project with real business or customer data:

- Rotate any credential or token that has been exposed.
- Remove secrets from the frontend and repository history where applicable.
- **Important:** the current client sends a shared API token from browser JavaScript. Any value shipped to a browser is visible to users and must not be treated as a secret, even if it has recently been rotated. Replace this pattern with an authentication design that does not expose a shared secret before using real customer or financial data.
- Enforce authorization and validation in the backend. The backend should fail closed if its required authentication configuration is missing.
- Use test data in screenshots and demonstrations.
- Never commit customer identity documents, phone numbers, or booking records.

## Project status

Personal project under development. Backend security, deployment configuration, and end-to-end workflows should be reviewed and tested before production use.

## Author

**Marun Sriram**  
[GitHub](https://github.com/Marunsriram)
