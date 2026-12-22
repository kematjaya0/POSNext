/** Same form as the server (nextend.tinting_import.job_number.normalize_job). */
export function normalizeJob(text) {
	return String(text ?? "")
		.trim()
		.replace(/\s+/g, " ")
		.toUpperCase();
}

/**
 * Whether the job fits the brand's machine pattern (full match). Without a
 * pattern, or with one the browser cannot read, the server decides.
 */
export function matchesJobPattern(job, pattern) {
	if (!pattern) return true;
	try {
		return new RegExp(`^(?:${pattern})$`).test(normalizeJob(job));
	} catch {
		return true;
	}
}
