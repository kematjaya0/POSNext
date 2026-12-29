<template>
	<Dialog
		v-if="view === 'dialog'"
		:model-value="true"
		:options="{ title: 'Pertanyaan auditor', size: 'lg' }"
	>
		<template #body-content>
			<div class="flex max-h-[65vh] flex-col overflow-y-auto">
				<KasusAuditPage />
			</div>
		</template>
	</Dialog>
	<div v-else class="flex h-screen flex-col bg-gray-50">
		<MobileShell role="kt" active="lainnya" :title="view === 'job' ? 'Job tinting' : 'Kasus audit'">
			<JobTintingPage v-if="view === 'job'" :offline="offline" />
			<KasusAuditPage v-else :offline="offline" :cabang="true" />
		</MobileShell>
	</div>
</template>

<script setup>
import KasusAuditPage from "@/components/mobile/audit/KasusAuditPage.vue"
import MobileShell from "@/components/mobile/MobileShell.vue"
import JobTintingPage from "@/components/mobile/tinting/JobTintingPage.vue"
import { Dialog } from "frappe-ui"

const query = new URLSearchParams(window.location.search)
const view = query.get("view") || "job"
const offline = query.get("offline") === "1"
document.body.classList.toggle("pos-mobile-ui", view !== "dialog")
</script>
