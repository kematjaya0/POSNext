import { ref } from "vue"

// Thin progress bar under the phone header: only appears when a tab's data takes
// longer than SHOW_AFTER ms, so quick loads never flash it.
export const SHOW_AFTER = 300

const pending = ref(0)
const visible = ref(false)
let timer = null

function start() {
	pending.value += 1
	if (pending.value === 1) {
		timer = setTimeout(() => {
			if (pending.value > 0) visible.value = true
		}, SHOW_AFTER)
	}
}

function done() {
	pending.value = Math.max(0, pending.value - 1)
	if (pending.value === 0) {
		clearTimeout(timer)
		timer = null
		visible.value = false
	}
}

// Runs the async loader and keeps the bar up while it is in flight.
async function track(action) {
	start()
	try {
		return await action()
	} finally {
		done()
	}
}

export function useTopProgress() {
	return { visible, pending, start, done, track }
}
