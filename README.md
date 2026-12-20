# MMM Cottage — Property Management System

A browser-based property-management application concept for managing cottage operations.

## Application areas

The project structure includes modules and assets for:

- Rooms and room settings
- Bookings and check-in / check-out workflows
- Customer records
- Expenses and partners
- Reports and invoice-related exports
- Application settings

## Technologies and libraries

- HTML, CSS, and JavaScript (ES modules)
- Google Apps Script integration
- Google Sheets-backed workflow (configured through the Apps Script service)
- Chart.js for report visualizations
- SheetJS for spreadsheet export
- jsPDF and html2canvas for PDF generation

## Run locally

1. Clone the repository.
2. Serve the project directory using a local static web server (ES modules should not be opened directly through `file://`).
3. Configure the Apps Script endpoint and authentication through a secure deployment configuration before use.

## Security notice

Before publishing or deploying, remove credentials and tokens from source code and Git history, rotate any credential that has been exposed, and use an approved secure configuration method. Never commit customer data, private documents, or live access credentials. The current application configuration should be reviewed before public use.

## Project status

Personal application project. Verify the backend configuration, access controls, and data handling before using it with real customer information.

## Author

Marun Sriram — https://github.com/Marunsriram
