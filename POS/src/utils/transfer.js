export async function uploadTransferProof(file) {
	const form = new FormData();
	form.append("file", file, file.name);
	form.append("is_private", "1");
	const response = await fetch("/api/method/upload_file", {
		method: "POST",
		headers: { Accept: "application/json", "X-Frappe-CSRF-Token": window.csrf_token },
		body: form,
	});
	const data = await response.json();
	if (!response.ok || !data.message?.file_url) throw new Error(data.exception || response.statusText);
	return data.message.file_url;
}

/** Group payment rows going to the same physical account. */
export function transferDestinations(rows, accounts) {
	const destinations = new Map();
	for (const { company, mode, amount } of rows) {
		const account = accounts?.[mode]?.[company] || null;
		const key = JSON.stringify([company, account?.name || mode]);
		if (!destinations.has(key)) destinations.set(key, { key, company, account, modes: [], amount: 0 });
		const destination = destinations.get(key);
		if (!destination.modes.includes(mode)) destination.modes.push(mode);
		destination.amount = Math.round((destination.amount + amount) * 100) / 100;
	}
	return [...destinations.values()];
}

/** Companies a mode of payment can be paid to: the setup's route list, else the accounts it has. */
export function modeCompanies(setup, mode) {
	const known = setup?.rute_company?.[mode];
	if (known?.length) return known;
	const accounts = setup?.rekening_mode?.[mode] || {};
	return Object.keys(accounts).filter((company) => accounts[company]);
}

/**
 * A delivery's non-cash payment goes to ONE company account, whole (the server pays that
 * company's bill first, then pays the other bill in cash from the change). The default
 * company is the first bill's; a mode with an account in one company only goes there.
 * @param {Array<{company: string}>} bills in payment order
 * @param {Object<string, number>} amounts per mode of payment
 */
export function deliveryTransferRows(bills, amounts, setup) {
	const companies = [...new Set((bills || []).map((bill) => bill.company))];
	return Object.entries(amounts)
		.filter(([, amount]) => amount > 0)
		.map(([mode, amount]) => {
			const fits = modeCompanies(setup, mode);
			// Never a company outside the bills; a missing account is refused by the dialog
			const company = companies.find((c) => fits.includes(c)) || companies[0];
			return { company, mode, amount: Math.round(amount * 100) / 100 };
		});
}
