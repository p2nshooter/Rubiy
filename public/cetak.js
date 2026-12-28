// Printable documents (invoices, certificates, statements): the button opens the print dialog, where the page can also be
// saved as PDF. A page opened with #cetak opens it at once.
document.querySelectorAll('[data-print]').forEach((b) => b.addEventListener('click', () => window.print()));
if (location.hash === '#cetak') window.addEventListener('load', () => setTimeout(() => window.print(), 400));
