<template>
	<div class="flex flex-1 flex-col text-[#36414C]" data-test="tinta-page">
		<!-- ===== Menu ===== -->
		<div v-if="view === 'menu'" class="flex flex-col gap-4 p-4" data-test="tinta-menu">
			<section v-if="perluDikerjakan.length" class="flex flex-col gap-1.5" data-test="tinta-perlu">
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">
					{{ __("Perlu dikerjakan") }}
				</h2>
				<div
					v-for="item in perluDikerjakan"
					:key="item.key"
					class="flex items-center gap-3 rounded-xl border border-[#F3D9A4] bg-[#FFF8E6] px-4 py-3"
					:data-test="`perlu-${item.key}`"
				>
					<div class="min-w-0 flex-1">
						<div class="text-[15px] font-semibold text-[#5C3D00]">{{ item.judul }}</div>
						<div class="text-xs text-[#7A5200]">{{ item.sub }}</div>
					</div>
					<button
						type="button"
						class="min-h-[44px] rounded-xl bg-[#DC4C31] px-4 text-sm font-semibold text-white active:bg-[#B83A23]"
						@click="buka(item.view)"
					>
						{{ item.tombol }}
					</button>
				</div>
			</section>

			<section v-for="group in menuGroups" :key="group.title" class="flex flex-col gap-1.5">
				<h2 class="px-1 text-xs font-semibold uppercase tracking-wide text-[#5F6B78]">{{ group.title }}</h2>
				<div class="divide-y divide-gray-100 overflow-hidden rounded-xl border border-gray-200 bg-white">
					<button
						v-for="item in group.items"
						:key="item.view"
						type="button"
						:data-item="item.view"
						class="flex min-h-[60px] w-full touch-manipulation items-center gap-3 px-4 py-2 text-start active:bg-gray-50"
						@click="buka(item.view)"
					>
						<span class="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-[#FBEDEA] text-[#B83A23]">
							<FeatherIcon :name="item.icon" class="h-5 w-5" />
						</span>
						<span class="min-w-0 flex-1">
							<span class="block text-[15px] font-medium">{{ item.label }}</span>
							<span class="block text-xs text-[#5F6B78]">{{ item.sub }}</span>
						</span>
						<span
							v-if="item.badge > 0"
							data-test="badge"
							class="min-w-[22px] rounded-full bg-[#C53030] px-1.5 text-center text-xs font-bold leading-[22px] text-white"
						>
							{{ item.badge }}
						</span>
						<FeatherIcon name="chevron-right" class="h-4 w-4 flex-shrink-0 text-gray-400" />
					</button>
				</div>
			</section>

			<p v-if="loaded && !menuGroups.length" class="px-1 text-sm text-[#5F6B78]" data-test="tinta-kosong">
				{{ __("Anda tidak punya akses ke menu tinta di cabang ini.") }}
			</p>
		</div>

		<!-- ===== Bagian ===== -->
		<div v-else class="flex flex-1 flex-col px-4 pt-4">
			<TuangTintaPanel
				v-if="view === 'tuang'"
				ref="panelRef"
				mobile
				:active="true"
				:default-warehouse="defaultWarehouse"
			/>
			<OpnameKanisterPanel v-else-if="view === 'opname'" ref="panelRef" mobile :active="true" />
			<TintaUnggah v-else-if="view === 'unggah'" :t="t" :warehouses="warehouses" />
			<TintaRiwayat v-else-if="view === 'riwayat'" :t="t" :warehouses="warehouses" />
			<TintaLaporan v-else-if="view === 'laporan'" :t="t" :warehouses="warehouses" />
		</div>
	</div>
</template>

<script setup>
import OpnameKanisterPanel from "@/components/sale/OpnameKanisterPanel.vue"
import TuangTintaPanel from "@/components/sale/TuangTintaPanel.vue"
import { today, usePemakaianTinta } from "@/composables/usePemakaianTinta"
import { call } from "@/utils/apiWrapper"
import { FeatherIcon } from "frappe-ui"
import { computed, onMounted, reactive, ref, watch } from "vue"
import TintaLaporan from "./TintaLaporan.vue"
import TintaRiwayat from "./TintaRiwayat.vue"
import TintaUnggah from "./TintaUnggah.vue"

// Phone "Tinta" page (design board TintaBeranda): one menu instead of five tabs. Tuang / Opname
// reuse the desktop panels in their phone layout; Unggah / Riwayat / Laporan share the desktop
// dialog's logic (usePemakaianTinta). Access is decided by the same server calls as on the desktop.
const props = defineProps({
	// Upload warehouses (nextend.pemakaian_tinta.get_upload_context); empty = no upload menus
	warehouses: { type: Array, default: () => [] },
	defaultWarehouse: { type: String, default: "" },
	// First view: menu, tuang, opname, unggah, riwayat, laporan
	initialView: { type: String, default: "menu" },
})
const emit = defineEmits(["title"])

const TITLES = {
	menu: "Tinta",
	tuang: "Tuang tinta",
	opname: "Opname kanister",
	unggah: "Unggah file mesin",
	riwayat: "Riwayat unggah",
	laporan: "Laporan pemakaian",
}
const GAGAL = ["Dibatalkan", "Ditolak", "Gagal"]

const view = ref(props.initialView)
const panelRef = ref(null)
const loaded = ref(false)
const tuang = ref({ allowed: false, menunggu: 0 })
const opnameMenunggu = ref(0)

const t = reactive(
	usePemakaianTinta({
		warehouses: () => props.warehouses,
		defaultWarehouse: () => props.defaultWarehouse,
		onSubmitted: () => {
			view.value = "riwayat"
		},
	})
)
const bisaUnggah = computed(() => props.warehouses.length > 0)

const menuGroups = computed(() => {
	const kerjakan = []
	if (tuang.value.allowed) {
		kerjakan.push({
			view: "tuang",
			label: __("Tuang tinta ke kanister"),
			sub: tuang.value.menunggu
				? __("{0} menunggu Auditor", [tuang.value.menunggu])
				: __("Kemasan dari gudang ke mesin"),
			icon: "droplet",
			badge: tuang.value.menunggu,
		})
		kerjakan.push({
			view: "opname",
			label: __("Opname kanister"),
			sub: opnameMenunggu.value
				? __("{0} menunggu Auditor", [opnameMenunggu.value])
				: __("Hitung sisa tinta di mesin"),
			icon: "check-square",
			badge: 0,
		})
	}
	if (bisaUnggah.value) {
		kerjakan.push({
			view: "unggah",
			label: __("Unggah file mesin"),
			sub: __("Sore saat closing"),
			icon: "upload",
			badge: 0,
		})
	}
	const lihat = bisaUnggah.value
		? [
				{ view: "riwayat", label: __("Riwayat unggah"), sub: __("Status file yang sudah diunggah"), icon: "clock", badge: 0 },
				{ view: "laporan", label: __("Laporan pemakaian"), sub: __("Per tinta dan per brand"), icon: "bar-chart-2", badge: 0 },
			]
		: []
	return [
		{ title: __("Kerjakan"), items: kerjakan },
		{ title: __("Lihat"), items: lihat },
	].filter((group) => group.items.length)
})

// Brands with a machine file / template whose file for today is not uploaded yet.
// Only judged on the unfiltered list (Riwayat filters change t.uploads).
const belumUnggah = computed(() => {
	if (!bisaUnggah.value || t.loadingList || t.riwayatDari || t.riwayatSampai || t.riwayatBrand !== null) return []
	const hariIni = today()
	const sudah = new Set(
		t.uploads
			.filter((u) => !GAGAL.includes(u.status) && u.periode_dari <= hariIni && hariIni <= u.periode_sampai)
			.map((u) => u.brand || "")
	)
	return [...new Set(t.pilihanFormat.map((opsi) => opsi.brand))].filter((brand) => !sudah.has(brand))
})
const perluDikerjakan = computed(() =>
	belumUnggah.value.length
		? [
				{
					key: "unggah",
					judul: __("File mesin hari ini belum diunggah"),
					sub: belumUnggah.value.map((brand) => brand || __("(Tanpa Brand)")).join(", "),
					tombol: __("Unggah"),
					view: "unggah",
				},
			]
		: []
)

const title = computed(() => {
	const mode = panelRef.value?.mode
	if (view.value === "tuang" && mode === "form") return __("Tuang baru")
	if (view.value === "opname" && mode === "form") return __("Opname baru")
	if (view.value === "unggah" && t.preview) return __("Periksa hasil")
	return __(TITLES[view.value] || "Tinta")
})
watch(title, (value) => emit("title", value), { immediate: true })

watch(view, (value) => {
	if (value === "menu") muatRingkasan()
})

onMounted(() => {
	if (bisaUnggah.value) t.open()
	muatRingkasan()
})

async function aman(fn, fallback) {
	try {
		return await fn()
	} catch {
		// Offline or no access: the row stays hidden / without a count
		return fallback
	}
}

async function muatRingkasan() {
	const context = await aman(() => call("nextend.tuang_tinta.get_context"), null)
	const allowed = Boolean(context?.allowed)
	if (allowed) {
		const [daftarTuang, daftarOpname] = await Promise.all([
			aman(() => call("nextend.tuang_tinta.riwayat", { status: "Baru" }), null),
			aman(() => call("nextend.opname_kanister.riwayat", { status: "Baru" }), []),
		])
		tuang.value = { allowed, menunggu: daftarTuang?.jumlah_baru || 0 }
		opnameMenunggu.value = (daftarOpname || []).length
	} else {
		tuang.value = { allowed: false, menunggu: 0 }
	}
	loaded.value = true
}

function buka(next) {
	view.value = next
}

// Header back: form -> list, result -> form, section -> menu. false = leave the page.
function back() {
	const panel = panelRef.value
	if ((view.value === "tuang" || view.value === "opname") && panel?.mode === "form") {
		panel.tutupForm()
		return true
	}
	if (view.value === "unggah" && t.preview) {
		t.preview = null
		return true
	}
	if (view.value !== "menu") {
		view.value = "menu"
		return true
	}
	return false
}

defineExpose({ back, view, buka })
</script>
