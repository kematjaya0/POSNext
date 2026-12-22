/**
 * The warehouses of the session's branch (nextend Warehouse Group), as the stock
 * store last saw them (also offline, from its cached scope).
 */
let warehouses = [];

export function setSessionBranch(list) {
	warehouses = list || [];
}

export function getSessionBranch() {
	return warehouses;
}
