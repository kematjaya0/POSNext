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

/** Apply a delivery's one payment in the same invoice order used at checkout. */
export function allocateDeliveryTransfer(bills, mode, amount) {
	let remaining = Math.round(amount * 100);
	const rows = [];
	for (const bill of bills) {
		const paid = Math.min(remaining, Math.max(0, Math.round(bill.amount * 100)));
		if (paid) rows.push({ company: bill.company, mode, amount: paid / 100 });
		remaining -= paid;
		if (remaining <= 0) break;
	}
	return rows;
}
