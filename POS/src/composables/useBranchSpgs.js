import { call } from "@/utils/apiWrapper";
import { ref } from "vue";

/**
 * Cashier: SPGs of the shift's branch, for the "SPG yang melayani" picker on
 * a direct sale. Loaded once per shift; the last list stays in memory so the
 * picker keeps working when the connection drops (nothing cached on disk).
 */
const branchSpgs = ref([]);
let loadedShift = null;

export function useBranchSpgs() {
	async function loadBranchSpgs(shiftName, { force = false } = {}) {
		if (!shiftName) return;
		if (!force && loadedShift === shiftName) return;
		try {
			const rows = await call("nextend.pos_order.get_branch_spgs", {
				pos_opening_shift: shiftName,
			});
			branchSpgs.value = Array.isArray(rows) ? rows : [];
			loadedShift = shiftName;
		} catch {
			// keep the last list; try again on the next call
		}
	}

	function resetBranchSpgs() {
		branchSpgs.value = [];
		loadedShift = null;
	}

	return { branchSpgs, loadBranchSpgs, resetBranchSpgs };
}
