// The report is downloaded through the form (functions/api/report.js), so its plain address leads there.
export const onRequest = ({ request }) => Response.redirect(new URL("/2027-marketing-report/#download", request.url).href, 302);
