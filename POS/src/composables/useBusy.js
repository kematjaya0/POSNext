import { ref } from "vue"

// Runs one async action at a time: while it is in flight, a second tap does nothing
// (the button also shows a spinner and is disabled, this is the guard behind it).
export function useBusy() {
	const busy = ref(false)

	async function run(action) {
		if (busy.value) return undefined
		busy.value = true
		try {
			return await action()
		} finally {
			busy.value = false
		}
	}

	return { busy, run }
}
